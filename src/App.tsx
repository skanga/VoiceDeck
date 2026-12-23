import { NavBar } from "./features/navbar/NavBar"
import { Content } from "./features/content/Content"

import { useRef } from "react"
import { DeckReview } from "./features/deck/DeckReview"

const App = () => {
  const dialog = useRef<HTMLDialogElement>(null)
  const openDeck =
    import.meta.env.VITE_DECK_IMPORT === "false"
      ? undefined
      : () => dialog.current?.showModal()
  return (
    <div className="app">
      <NavBar openDeck={openDeck} />
      <Content openDeck={openDeck} />
      {openDeck && <DeckReview dialog={dialog} />}
    </div>
  )
}

export default App
