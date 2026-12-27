import type { NextConfig } from "next"

const config: NextConfig = {
  serverExternalPackages: ["onnxruntime-web"],
  outputFileTracingIncludes: {
    "/api/answer": [
      "./.model/model.onnx", "./.model/vocab.txt",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
    ],
  },
}
export default config
