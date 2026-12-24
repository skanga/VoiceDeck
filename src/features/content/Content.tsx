import { useEffect, useLayoutEffect, useRef } from "react"
import { escape } from "html-escaper"
import { useAppDispatch, useAppSelector } from "../../app/hooks"
import {
  setContent,
  setFinalTranscriptIndex,
  setInterimTranscriptIndex,
} from "./contentSlice"

import {
  toggleEdit,
  selectStatus,
  selectHorizontallyFlipped,
  selectVerticallyFlipped,
  selectFontSize,
  selectMargin,
  selectOpacity,
  selectScrollOffset,
} from "../navbar/navbarSlice"

import {
  selectRawText,
  selectTextElements,
  selectFinalTranscriptIndex,
  selectInterimTranscriptIndex,
} from "./contentSlice"

import { startTeleprompter, stopTeleprompter } from "../../app/thunks"

export const Content = ({ openDeck }: { openDeck?: () => void }) => {
  const dispatch = useAppDispatch()

  const status = useAppSelector(selectStatus)
  const fontSize = useAppSelector(selectFontSize)
  const margin = useAppSelector(selectMargin)
  const opacity = useAppSelector(selectOpacity)
  const scrollOffset = useAppSelector(selectScrollOffset)
  const horizontallyFlipped = useAppSelector(selectHorizontallyFlipped)
  const verticallyFlipped = useAppSelector(selectVerticallyFlipped)
  const rawText = useAppSelector(selectRawText)
  const textElements = useAppSelector(selectTextElements)
  const finalTranscriptIndex = useAppSelector(selectFinalTranscriptIndex)
  const interimTranscriptIndex = useAppSelector(selectInterimTranscriptIndex)

  const style = {
    fontSize: `${fontSize}px`,
    paddingInline: `min(${margin}px, 15%)`,
  }

  const containerRef = useRef<null | HTMLDivElement>(null)
  const lastRef = useRef<null | HTMLDivElement>(null)
  const bottomSpacerRef = useRef<null | HTMLDivElement>(null)

  useEffect(() => {
    if (containerRef.current) {
      if (lastRef.current) {
        containerRef.current.scrollTo({
          top: Math.max(lastRef.current.offsetTop - scrollOffset, 0),
          behavior: "auto",
        })
      } else {
        containerRef.current.scrollTo({
          top: 0,
          behavior: "auto",
        })
      }
    }
  }, [
    interimTranscriptIndex,
    finalTranscriptIndex,
    scrollOffset,
    status,
    fontSize,
    margin,
  ])

  useLayoutEffect(() => {
    if (!containerRef.current || !bottomSpacerRef.current) {
      return
    }

    const containerHeight = containerRef.current.clientHeight
    bottomSpacerRef.current.style.height = `${scrollOffset + containerHeight}px`
  }, [scrollOffset, textElements.length, status])

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (
        status === "editing" ||
        !rawText.trim() ||
        document.querySelector("dialog[open]")
      )
        return

      // Skip when an input element has focus (e.g. the toolbar sliders) so
      // the keystroke keeps its native behavior instead of jumping around
      // the transcript.
      const activeElement = document.activeElement
      const isInputFocused =
        activeElement &&
        ((activeElement.tagName === "BUTTON" &&
          event.code === "Space" &&
          activeElement.matches(":focus-visible")) ||
          activeElement.tagName === "INPUT" ||
          activeElement.tagName === "SELECT" ||
          activeElement.tagName === "TEXTAREA" ||
          activeElement.getAttribute("contenteditable") === "true")
      if (isInputFocused) return

      const maxIndex = textElements.length - 1

      if (event.code === "Escape") {
        if (event.repeat) return
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {})
          return
        }
        event.preventDefault()
        dispatch(stopTeleprompter())
      } else if (event.code === "Space") {
        event.preventDefault()
        if (status === "stopped") {
          dispatch(startTeleprompter())
        } else if (status === "started") {
          dispatch(stopTeleprompter())
        }
      } else if (event.code === "ArrowUp") {
        event.preventDefault()
        dispatch(
          setFinalTranscriptIndex(Math.max(-1, finalTranscriptIndex - 15)),
        )
        dispatch(
          setInterimTranscriptIndex(Math.max(-1, interimTranscriptIndex - 15)),
        )
      } else if (event.code === "ArrowLeft") {
        event.preventDefault()
        dispatch(
          setFinalTranscriptIndex(Math.max(-1, finalTranscriptIndex - 5)),
        )
        dispatch(
          setInterimTranscriptIndex(Math.max(-1, interimTranscriptIndex - 5)),
        )
      } else if (event.code === "ArrowDown") {
        event.preventDefault()
        dispatch(
          setFinalTranscriptIndex(
            Math.min(maxIndex, finalTranscriptIndex + 15),
          ),
        )
        dispatch(
          setInterimTranscriptIndex(
            Math.min(maxIndex, interimTranscriptIndex + 15),
          ),
        )
      } else if (event.code === "ArrowRight") {
        event.preventDefault()
        dispatch(
          setFinalTranscriptIndex(Math.min(maxIndex, finalTranscriptIndex + 5)),
        )
        dispatch(
          setInterimTranscriptIndex(
            Math.min(maxIndex, interimTranscriptIndex + 5),
          ),
        )
      }
    }

    window.addEventListener("keydown", handleKeyPress)
    return () => {
      window.removeEventListener("keydown", handleKeyPress)
    }
  })

  return (
    <main className="content-area">
      {status === "editing" ? (
        <textarea
          className="content"
          autoFocus
          aria-label="Script"
          placeholder="Type or paste your script here…"
          style={style}
          value={rawText}
          onChange={e => dispatch(setContent(e.target.value || ""))}
        />
      ) : !rawText.trim() ? (
        <section className="welcome">
          <div className="wave" aria-hidden="true">
            {[
              4, 8, 5, 13, 23, 10, 20, 40, 28, 12, 34, 59, 82, 50, 19, 33, 63,
              42, 20, 12, 27, 16, 9, 13, 6, 4,
            ].map((height, i) => (
              <b key={i} style={{ height }} />
            ))}
          </div>
          <h1>
            {openDeck
              ? "Start with a text script or a slide deck"
              : "Start with your script"}
          </h1>
          <p>
            {openDeck ? (
              <>
                VoiceDeck scrolls your script or speaker notes as you speak.
                <br />
                Open PowerPoint (.pptx) or PDF files.
              </>
            ) : (
              "Read aloud and the text will scroll with your voice."
            )}
          </p>
          <div className="welcome-actions">
            <button
              title="Edit"
              className="primary"
              onClick={() => dispatch(toggleEdit())}
            >
              <i className="fa-solid fa-pen" aria-hidden="true" />
              Add text script
            </button>
            {openDeck && (
              <button className="primary" onClick={openDeck}>
                <i className="fa-solid fa-display" aria-hidden="true" />
                Open slide deck
              </button>
            )}
          </div>
          <small className="welcome-privacy">
            <i className="fa-solid fa-lock" aria-hidden="true" />
            {openDeck
              ? "Your files and text never leave your browser."
              : "Your text never leaves your browser."}
          </small>
        </section>
      ) : (
        <div
          className="content"
          ref={containerRef}
          style={{
            ...style,
            opacity: opacity / 100,
            transform: `scale(${horizontallyFlipped ? "-1" : "1"}, ${verticallyFlipped ? "-1" : "1"})`,
          }}
        >
          {textElements.map((textElement, index, array) => {
            const itemProps =
              interimTranscriptIndex > 0 &&
              index === Math.min(interimTranscriptIndex + 2, array.length - 1)
                ? { ref: lastRef }
                : {}
            return (
              <span
                key={textElement.index}
                onClick={() => {
                  dispatch(setFinalTranscriptIndex(index - 1))
                  dispatch(setInterimTranscriptIndex(index - 1))
                }}
                className={
                  finalTranscriptIndex > 0 &&
                  textElement.index <= finalTranscriptIndex + 1
                    ? "final-transcript"
                    : interimTranscriptIndex > 0 &&
                        textElement.index <= interimTranscriptIndex + 1
                      ? "interim-transcript"
                      : "has-text-white"
                }
                {...itemProps}
                dangerouslySetInnerHTML={{
                  __html: escape(textElement.value).replace(/\n/g, "<br>"),
                }}
              />
            )
          })}
          <div
            aria-hidden="true"
            ref={bottomSpacerRef}
            style={{ height: 0, flexShrink: 0 }}
          />
        </div>
      )}
    </main>
  )
}
