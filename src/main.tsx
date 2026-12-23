import "@fortawesome/fontawesome-free/css/all.min.css"
import React from "react"
import { createRoot } from "react-dom/client"
import { Provider } from "react-redux"
import App from "./App"
import { persistentStore } from "./app/persistence"
import "./index.scss"

const container = document.getElementById("root")

if (container) {
  const root = createRoot(container)

  void persistentStore().then(store =>
    root.render(
      <React.StrictMode>
        <Provider store={store}>
          <App />
        </Provider>
      </React.StrictMode>,
    ),
  )
} else {
  throw new Error(
    "Root element with ID 'root' was not found in the document. Ensure there is a corresponding HTML element with the ID 'root' in your HTML file.",
  )
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .catch(error => console.warn("Offline app unavailable", error))
}
