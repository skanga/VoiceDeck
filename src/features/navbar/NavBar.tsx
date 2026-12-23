import { useEffect, useState, useSyncExternalStore, useRef } from "react"
import {
  observeModel,
  subscribeStartup,
  startupSnapshot,
} from "../../lib/offline"
import { useAppDispatch, useAppSelector } from "../../app/hooks"

import { startTeleprompter, stopTeleprompter } from "../../app/thunks"

import {
  resetDisplay,
  setRemember,
  toggleEdit,
  flipHorizontally,
  flipVertically,
  setFontSize,
  setMargin,
  setOpacity,
  setScrollOffset,
  selectStatus,
  selectHorizontallyFlipped,
  selectVerticallyFlipped,
  selectFontSize,
  selectMargin,
  selectOpacity,
  selectScrollOffset,
} from "./navbarSlice"

import { clearScript, resetTranscriptionIndices } from "../content/contentSlice"

export const NavBar = ({ openDeck }: { openDeck?: () => void }) => {
  const startup = useSyncExternalStore(subscribeStartup, startupSnapshot)
  const dialog = useRef<HTMLDialogElement>(null)
  const { listening, remember, storageError } = useAppSelector(
    state => state.navbar,
  )
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "failed">(
    "idle",
  )
  useEffect(() => {
    return observeModel(setPhase)
  }, [])
  const dispatch = useAppDispatch()

  const status = useAppSelector(selectStatus)
  const fontSize = useAppSelector(selectFontSize)
  const margin = useAppSelector(selectMargin)
  const opacity = useAppSelector(selectOpacity)
  const scrollOffset = useAppSelector(selectScrollOffset)
  const horizontallyFlipped = useAppSelector(selectHorizontallyFlipped)
  const verticallyFlipped = useAppSelector(selectVerticallyFlipped)

  const settings = useRef<HTMLDialogElement>(null)
  const hasScript = useAppSelector(state => !!state.content.rawText.trim())
  const resume = useAppSelector(
    state =>
      state.content.interimTranscriptIndex > 0 &&
      state.content.interimTranscriptIndex <
        state.content.textElements.length - 2,
  )
  const running = status === "started"
  const editing = status === "editing"
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement)
  const [hidden, setHidden] = useState(false)
  const immersive = fullscreen && running && listening
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", sync)
    return () => document.removeEventListener("fullscreenchange", sync)
  }, [])
  useEffect(() => {
    if (!immersive) return
    let timer: number
    const reveal = () => {
      setHidden(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setHidden(true), 2000)
    }
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Tab" || event.key === "Escape") reveal()
    }
    reveal()
    window.addEventListener("pointermove", reveal)
    window.addEventListener("pointerdown", reveal)
    window.addEventListener("keydown", keyboard)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("pointermove", reveal)
      window.removeEventListener("pointerdown", reveal)
      window.removeEventListener("keydown", keyboard)
    }
  }, [immersive])
  const label =
    phase === "failed"
      ? "Model failed · Start to retry"
      : phase !== "ready"
        ? "Preparing…"
        : !running
          ? "Offline ready"
          : listening
            ? "Listening offline"
            : "Waiting for microphone…"
  return (
    <header
      data-immersive={immersive}
      data-hidden={immersive && hidden}
      className={hasScript && !running && !editing ? "preview" : ""}
    >
      <div className="brand">
        <img src="./icon.svg" alt="" width="36" height="36" />
        <strong>VoiceDeck</strong>
      </div>
      <button
        className={"status " + phase}
        aria-label="Startup"
        title="Startup details"
        onClick={() => dialog.current?.showModal()}
      >
        <span role="status">{label}</span>
      </button>
      <nav aria-label="Script controls">
        {document.fullscreenEnabled &&
          ((hasScript && !editing) || fullscreen) && (
            <button
              title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
              aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
              onClick={async e => {
                e.currentTarget.blur()
                try {
                  if (document.fullscreenElement)
                    await document.exitFullscreen()
                  else await document.documentElement.requestFullscreen()
                } catch {
                  window.alert("Your browser could not switch fullscreen mode.")
                }
              }}
            >
              <i
                className={
                  fullscreen ? "fa-solid fa-compress" : "fa-solid fa-expand"
                }
              />
            </button>
          )}
        {!editing && !running && (
          <>
            {hasScript && (
              <button
                title="Restart from the beginning"
                aria-label="Restart from the beginning"
                onClick={() => dispatch(resetTranscriptionIndices())}
              >
                <i className="fa-solid fa-rotate-left" />
              </button>
            )}
            <button
              aria-label="Display settings"
              title="Display settings"
              onClick={() => settings.current?.showModal()}
            >
              <i className="fa-solid fa-sliders" />
            </button>
          </>
        )}
        {!running && (hasScript || editing) && (
          <button
            title="Edit"
            className={editing ? "primary" : ""}
            onClick={() => dispatch(toggleEdit())}
          >
            <i className={editing ? "fa-solid fa-check" : "fa-solid fa-pen"} />
            {editing ? "Done" : "Edit"}
          </button>
        )}
        {!editing && hasScript && (
          <button
            className={running ? "stop" : "primary"}
            title={running ? "Stop" : resume ? "Resume" : "Start"}
            aria-label={running ? "Stop" : resume ? "Resume" : "Start"}
            onClick={() =>
              dispatch(running ? stopTeleprompter() : startTeleprompter())
            }
          >
            <i className={running ? "fa-solid fa-stop" : "fa-solid fa-play"} />
            {running ? "Stop" : resume ? "Resume" : "Start"}
          </button>
        )}
      </nav>
      <dialog
        ref={settings}
        aria-label="Display settings"
        onKeyDown={e => e.stopPropagation()}
      >
        <h2>Display settings</h2>
        {hasScript && openDeck && (
          <button
            className="open-deck"
            onClick={() => {
              settings.current?.close()
              openDeck()
            }}
          >
            Open presentation
          </button>
        )}
        {(
          [
            ["Text size", fontSize, 10, 200, 5, setFontSize],
            ["Side margins", margin, 0, 500, 10, setMargin],
            ["Brightness", opacity, 0, 100, 10, setOpacity],
            ["Reading line", scrollOffset, 10, 200, 10, setScrollOffset],
          ] as const
        ).map(([title, value, min, max, step, action]) => (
          <label key={title}>
            {title}
            <output>
              {value}
              {title === "Brightness" ? "%" : " px"}
            </output>
            <input
              type="range"
              aria-label={title}
              min={min}
              max={max}
              step={step}
              value={value}
              onChange={e => dispatch(action(e.target.valueAsNumber))}
            />
          </label>
        ))}
        <div className="mirror">
          <button
            aria-pressed={horizontallyFlipped}
            onClick={() => dispatch(flipHorizontally())}
          >
            <i className="fa-solid fa-left-right" />
            Flip X
          </button>
          <button
            aria-pressed={verticallyFlipped}
            onClick={() => dispatch(flipVertically())}
          >
            <i className="fa-solid fa-up-down" />
            Flip Y
          </button>
          <button onClick={() => dispatch(resetDisplay())}>
            Reset display
          </button>
        </div>
        <div className="saving">
          <label>
            <input
              type="checkbox"
              checked={remember}
              onChange={e => dispatch(setRemember(e.target.checked))}
            />
            Remember script
          </label>
          <small>
            {remember
              ? "Saved in this browser. Turn off to delete the saved copy."
              : "Your script stays in this tab only."}
          </small>
          {storageError && (
            <small role="alert">
              Browser storage unavailable. Changes may not be saved.
            </small>
          )}
        </div>
        <div className="mirror">
          {remember && hasScript && (
            <button
              className="clear"
              onClick={() => {
                if (
                  window.confirm(
                    "Remove this script from the screen and this browser?",
                  )
                ) {
                  dispatch(clearScript())
                  settings.current?.close()
                }
              }}
            >
              Clear saved script
            </button>
          )}
          <button className="primary" onClick={() => settings.current?.close()}>
            Done
          </button>
        </div>
      </dialog>
      <dialog
        ref={dialog}
        aria-label="Offline startup"
        onKeyDown={e => e.stopPropagation()}
      >
        <h2>Offline startup</h2>
        {phase !== "ready" && <p>{startup.stage}</p>}
        <table>
          <tbody>
            {Object.entries(startup.report).map(([key, value]) => (
              <tr key={key}>
                <th>{key}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="primary" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </dialog>
    </header>
  )
}
