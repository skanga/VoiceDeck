"""Convert the verified Zipformer networks with the same ORT version as WASM."""
import sys
from pathlib import Path

import onnxruntime as ort

folder = Path(sys.argv[1])
if ort.__version__ != "1.17.1":
    raise RuntimeError("Install onnxruntime==1.17.1 to match the browser runtime")

for part in ("decoder", "encoder", "joiner"):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED
    options.optimized_model_filepath = str(folder / f"{part}.ort")
    options.add_session_config_entry("session.save_model_format", "ORT")
    ort.InferenceSession(
        str(folder / f"{part}-epoch-99-avg-1.int8.onnx"),
        options,
        providers=["CPUExecutionProvider"],
    )
