import type { NextConfig } from "next"

const wasm = [
  "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
  "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
]

const config: NextConfig = {
  serverExternalPackages: ["onnxruntime-web"],
  outputFileTracingIncludes: {
    "/api/answer": ["./.model/model.onnx", "./.model/vocab.txt", ...wasm],
    "/api/generate": ["./.model/flan-*", "./.model/model.onnx", "./.model/vocab.txt", ...wasm],
  },
}
export default config
