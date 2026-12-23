import { readDeck } from "./reader"
import { ImportIssue, openPackage } from "./package"

self.onmessage = async ({
  data,
}: MessageEvent<{ file: File; render: boolean }>) => {
  try {
    const pkg = openPackage(new Uint8Array(await data.file.arrayBuffer()))
    const manifest = readDeck(pkg)
    self.postMessage({
      manifest,
      preview: data.render ? pkg.preview() : undefined,
    })
  } catch (error) {
    self.postMessage({
      error:
        error instanceof ImportIssue
          ? error.message
          : "Could not read the presentation. Export an unencrypted .pptx and retry.",
    })
  }
}
