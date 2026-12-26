"""Move top-level skimage imports into radon_enhance; verify preprocessing is bit-identical."""
import ast
import shutil
import sys
from pathlib import Path

import numpy as np

path = Path(__file__).resolve().with_name("physics_pipeline.py")
src = path.read_text()
tree = ast.parse(src)


def is_skimage(n: ast.stmt) -> bool:
    if isinstance(n, ast.ImportFrom):
        return (n.module or "").split(".")[0] == "skimage"
    return isinstance(n, ast.Import) and any(a.name.split(".")[0] == "skimage" for a in n.names)


imports = [n for n in tree.body if is_skimage(n)]
if not imports:
    sys.exit("No top-level skimage import; nothing to patch.")
names = {(a.asname or a.name).split(".")[0] for n in imports for a in n.names}
fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "radon_enhance")
leaks = [x.lineno for x in ast.walk(tree) if isinstance(x, ast.Name) and x.id in names
         and not fn.lineno <= x.lineno <= fn.end_lineno]
if leaks:
    sys.exit(f"skimage is also used outside radon_enhance (lines {leaks}); not patching.")

has_doc = ast.get_docstring(fn) is not None
first = fn.body[1] if has_doc and len(fn.body) > 1 else fn.body[0]
moved = [" " * first.col_offset + ast.get_source_segment(src, n) + "\n" for n in imports]
drop = {i for n in imports for i in range(n.lineno - 1, n.end_lineno)}
out: list[str] = []
for i, line in enumerate(src.splitlines(keepends=True)):
    if i == first.lineno - 1:
        out += moved
    if i not in drop:
        out.append(line)
new = "".join(out)

burst = np.random.default_rng(0).random((5, 128, 128)).astype(np.float32)


def run(code: str) -> np.ndarray:
    ns: dict = {"__name__": "pp_check"}
    exec(compile(code, str(path), "exec"), ns)
    return ns["build_model_input"](burst)[0]


assert np.array_equal(run(src), run(new)), "Preprocessing changed; aborting."
shutil.copy(path, path.with_suffix(".py.bak"))
path.write_text(new)
print("Patched. Backup: physics_pipeline.py.bak; build_model_input output identical.")