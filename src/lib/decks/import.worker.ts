import { readDeck } from "./reader"
import { ImportIssue } from "./package"

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const manifest = readDeck(new Uint8Array(await data.arrayBuffer()))
    self.postMessage({ manifest })
  } catch (error) {
    self.postMessage({
      error:
        error instanceof ImportIssue
          ? error.message
          : "Could not read the presentation. Export an unencrypted .pptx and retry.",
    })
  }
}
