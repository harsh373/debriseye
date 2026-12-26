"""FastAPI service: GET /health and POST /infer (JSON or .npz upload)."""
from __future__ import annotations

import asyncio
import io
import json
import os
import zipfile
from contextlib import asynccontextmanager
from typing import AsyncIterator

import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from inference import RELIABILITY_WARNING, Predictor

BURST_SHAPE = (5, 128, 128)
MAX_BYTES = 4 * 1024 * 1024
ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000")
lock = asyncio.Lock()  # one inference at a time keeps memory bounded


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.predictor = Predictor()
    yield


app = FastAPI(title="DEBRISEYE inference", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip().rstrip("/") for o in ORIGINS.split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def read_npz(data: bytes) -> np.ndarray:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if archive.getinfo("burst.npy").file_size > MAX_BYTES:
            raise ValueError("burst array is too large")
    with np.load(io.BytesIO(data), allow_pickle=False) as npz:
        return npz["burst"]


def validate(array: np.ndarray) -> np.ndarray:
    if array.shape != BURST_SHAPE:
        raise ValueError(f"burst must have shape {BURST_SHAPE}, got {array.shape}")
    burst = array.astype(np.float32)
    if not np.isfinite(burst).all() or burst.min() < 0 or burst.max() > 1:
        raise ValueError("burst values must be finite and in [0, 1]")
    return burst


async def parse_burst(request: Request) -> np.ndarray:
    length = request.headers.get("content-length")
    if length is None:
        raise HTTPException(411, "Content-Length header is required")
    if int(length) > MAX_BYTES:
        raise HTTPException(413, "request is too large")
    try:
        if request.headers.get("content-type", "").startswith("multipart/form-data"):
            async with request.form() as form:
                array = read_npz(await form["file"].read())
        else:
            array = np.asarray((await request.json())["burst"], dtype=np.float32)
        return validate(array)
    except (KeyError, TypeError, ValueError, AttributeError, zipfile.BadZipFile) as error:
        raise HTTPException(422, f"invalid input: {error}") from error


@app.get("/health")
def health(request: Request) -> dict:
    predictor = getattr(request.app.state, "predictor", None)
    return {
        "status": "ok",
        "model_loaded": predictor is not None,
        "calibration": predictor.cal if predictor else None,
        "reliability_warning": RELIABILITY_WARNING,
    }


@app.post("/infer")
async def infer(request: Request) -> dict:
    burst = await parse_burst(request)
    async with lock:
        return await run_in_threadpool(request.app.state.predictor.predict, burst)