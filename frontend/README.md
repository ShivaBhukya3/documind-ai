# DocuMind AI web app

[Open the app](https://documind-ai-sage.vercel.app/chat). Choose **Try a sample** and ask **When does the pilot launch?** to see the answer and its highlighted source.

## Run locally

Use Node 24 and npm in this directory.

```sh
npm ci
npm run dev
```

Open http://localhost:3000/chat. The preparation script copies the PDF.js worker and font assets, then downloads a pinned [DistilBERT SQuAD ONNX model](https://huggingface.co/Xenova/distilbert-base-uncased-distilled-squad/tree/ac4f4e5e413ba923fd1a0091e2c2234d553d77fb) and vocabulary. SHA-256 checks verify both files. The first build needs internet access and about 67 MB for the model. No API key is required.

## How answers work

- PDF.js, Office XML extraction and text parsers run on the device. Supported files include PDF with selectable text, DOCX, PPTX, TXT, Markdown and CSV with headers. Scanned images require OCR before importing. The browser accepts up to 20 files, 15 MB each, with a limit of one million extracted characters per file and 500 PDF pages.
- The browser ranks passages using BM25. AI mode posts the question and up to 2,000 characters of matching text to the same-origin `/api/answer` function. A quantized English DistilBERT model selects a literal span. The server loads the model from the deployment, keeps it warm, and does not write questions or passages to application storage or logs.
- This is extractive Q&A. Ask standalone factual questions in English. A matched passage can still be misleading, so check it against the original. Summaries pick representative sentences. Questions with insufficient keyword overlap show a no-match message. If inference is unavailable the app labels the local passages explicitly.
- In **Settings → Local search**, text and questions stay on the device. IndexedDB keeps extracted text, preferences and the last 200 answers per browser profile. Avoid shared profiles for sensitive material. Clearing site data removes the workspace. Deleting a document removes answers citing it. History is available under Analytics. Keep original files separately.

## Verify and deploy

```sh
npm run lint
npm run build
npm test
npm start
```

Set the Vercel project root to `frontend` and use `npm run build`. The Node function includes the pinned weights and WebAssembly runtime via Next.js file tracing. No Render service, external database or public client keys are required. The Python/Streamlit stack in the parent directory is separate. Its existing uploads and metadata are not imported into browser workspaces.

With the app running, use the following check against its origin to verify real model inference, validation and cross-origin request handling with synthetic data.

```sh
node scripts/check-live.mjs http://localhost:3000
```
