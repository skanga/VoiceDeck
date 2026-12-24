// Runs only in the temporary release test site. Keep all canvas references
// inside this page, and never attach an automation or debugger session.
;(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  const report = label => fetch("/checkpoint/" + encodeURIComponent(label))
  const query = selector => document.querySelector(selector)

  async function until(condition, label) {
    for (let i = 0; i < 2400; i++) {
      if (condition()) return
      await wait(25)
    }
    throw Error("Timeout waiting for " + label)
  }

  let cycle = 0
  try {
    const response = await fetch("/sample.pptx")
    if (!response.ok) throw Error("Missing sample")
    const file = new File([await response.arrayBuffer()], "sample.pptx")
    await until(
      () => document.querySelector("header .status")?.textContent === "Ready",
      "speech",
    )
    await report("base")
    for (cycle = 1; cycle <= 100; cycle++) {
      const open = [...document.querySelectorAll("button")].find(
        b => b.innerText.trim() === "Open presentation" && b.offsetWidth,
      )
      open.click()
      const input = query("dialog input[type=file]")
      const transfer = new DataTransfer()
      transfer.items.add(file)
      input.files = transfer.files
      input.dispatchEvent(new Event("change", { bubbles: true }))
      const selector = ".frame[data-state=ready] canvas"
      await until(() => query(selector)?.width > 500, "preview")
      await wait(450)
      const preview = query(selector)
      if (preview.height <= 300 || preview.toDataURL().length <= 10000)
        throw Error("Invalid preview")
      if (document.querySelectorAll("iframe").length !== 1)
        throw Error("Unexpected renderer count")
      query('[aria-label="Close notes"]').click()
      await until(() => !query("dialog[open], iframe"), "close")
      await until(() => !preview.width && !preview.height, "canvas release")
      await wait(300)
      await report(cycle)
    }
    await wait(10000)
    await report("settled")
  } catch (error) {
    await report("Cycle " + cycle + " failed with " + error.message)
  }
})()
