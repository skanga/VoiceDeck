import type { AppThunk } from "./store"
import { start, stop, microphoneReady } from "../features/navbar/navbarSlice"
import {
  resetTranscriptionIndices,
  setFinalTranscriptIndex,
  setInterimTranscriptIndex,
} from "../features/content/contentSlice"
import { OfflineRecognizer } from "../lib/offline"
import { computeSpeechRecognitionTokenIndex } from "../lib/speech-matcher"

let speechRecognizer: OfflineRecognizer | null = null

export const startTeleprompter = (): AppThunk => (dispatch, getState) => {
  const { interimTranscriptIndex, textElements } = getState().content
  if (
    interimTranscriptIndex > 0 &&
    interimTranscriptIndex >= textElements.length - 2
  )
    dispatch(resetTranscriptionIndices())
  dispatch(start())

  speechRecognizer?.stop()
  const current = new OfflineRecognizer(
    () => dispatch(microphoneReady()),
    reason => {
      if (speechRecognizer !== current) return
      dispatch(stopTeleprompter())
      window.alert(reason)
    },
  )
  speechRecognizer = current

  speechRecognizer.onresult(
    (final_transcript: string, interim_transcript: string) => {
      const { textElements, finalTranscriptIndex: lastFinalTranscriptIndex } =
        getState().content

      if (final_transcript !== "") {
        const finalTranscriptIndex = computeSpeechRecognitionTokenIndex(
          final_transcript,
          textElements,
          lastFinalTranscriptIndex,
        )
        dispatch(setFinalTranscriptIndex(finalTranscriptIndex))
        dispatch(setInterimTranscriptIndex(finalTranscriptIndex))
      }

      if (interim_transcript !== "") {
        const interimTranscriptIndex = computeSpeechRecognitionTokenIndex(
          interim_transcript,
          textElements,
          lastFinalTranscriptIndex,
        )
        dispatch(setInterimTranscriptIndex(interimTranscriptIndex))
      }
    },
  )

  speechRecognizer.start()
}

export const stopTeleprompter = (): AppThunk => dispatch => {
  if (speechRecognizer !== null) {
    speechRecognizer.stop()
    speechRecognizer = null
  }

  dispatch(stop())
}
