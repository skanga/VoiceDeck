# VoiceDeck

**Read your slides at your own pace and keep your speaker notes private.** VoiceDeck is a free, voice-controlled teleprompter and slide presenter that runs in your browser. It follows your speech, scrolls your script or speaker notes, and can advance slides while you keep talking.

**[Open VoiceDeck](https://skanga.github.io/VoiceDeck/)** · No installation or account required · English speech recognition

**Your PowerPoint, PDF, script and speaker notes stay in your browser.** VoiceDeck never uploads them. It recognizes speech on your device without uploading or saving microphone audio. The first visit downloads the app and speech model.

## Read a script

For a video, speech or interview, paste your text and start talking. You can pause to take a breath without a fixed-speed prompt scrolling past you.

1. Choose **Add text script**, paste your script and select **Done**.
2. Wait for **Ready**, select **Start** and allow microphone access. When the toolbar says **Listening**, read aloud. Words dim as you say them. Click any word to pick up there.
3. Use **Display settings** to adjust text size, margins, brightness, the reading line or mirroring. In **Fullscreen**, move the pointer to reveal the controls or press **Escape** to exit. Listening continues until you select **Stop**.

## Present a slide deck

Choose **Open slide deck** and drop in your files. If you already have a script open, stop listening and choose **Display settings → Open slide deck**.

| What you have | How to use it |
| --- | --- |
| PowerPoint (.pptx) | VoiceDeck extracts your speaker notes. Review the slide previews and use **Edit notes** to make changes. |
| PDF | Each page becomes a slide. Use **Edit notes** to add what you want to say. |
| PowerPoint and a matching PDF | Open both together to use the PDF visuals and PowerPoint notes. Check each pairing and select **Confirm pairing**. |

**For the closest match to PowerPoint**, export a slides-only PDF with one page per slide. Never use a notes-page export for the audience. Slides are static. Fonts, charts and SmartArt may look different, and animations, transitions and embedded media do not play. Save older `.ppt` files as `.pptx` first.

### Present and advance slides

Choose a starting slide in the preview, then select one of two modes.

- **Present** opens a separate **VoiceDeck Audience** window and shows the selected slide immediately. Allow popups if prompted.
- **Rehearse** keeps the slides and notes in your window so you can practice privately. Select **‹ Review** to return to the deck.

Both modes start listening when the slide has notes. Allow microphone access when prompted. If access is denied, use the arrow keys to navigate and select **Retry** when ready. A slide without notes uses manual navigation.

The underline follows your place in the notes. Click a word to reposition, use **Space** to pause or resume listening, and press **Page Up** or **Page Down** to change slides.

**Auto on** is the default each time you enter presenter view. Select it to switch to manual slide changes. With Auto on, VoiceDeck uses your speech to advance slides. You can continue straight into the next note or pause after the last word. A brief silence can confirm a strong ending. Pausing mid-sentence won’t advance the slide on its own. If you paraphrase, try to keep the last few words of the note. Click the **Next slide** warning to cancel a pending change.

For notes of one to seven words, read the entire cue exactly. VoiceDeck can join split words such as “every one” for “everyone.” For one- and two-word cues, pause for confirmation or keep speaking into the next note. If you keep speaking during the warning, VoiceDeck waits for the next opening to match. Press **Page Down** if VoiceDeck misses the ending. An empty note stops listening. Move to a slide with notes and resume. The last slide stays on screen until you finish.

### Show only the slides

1. Select **Present**. Check that **Live** appears and the audience window shows the right slide. If a popup was blocked, allow popups and choose **Retry audience**, then **Show slides**.
2. Move **VoiceDeck Audience** to your projector or share **only that window** in your meeting. VoiceDeck does not start screen sharing. Sharing your whole screen can reveal your notes.
3. Use **Blank** to hide the slide while navigating privately. Select **Show slides** to resume. To switch from private practice without leaving the current slide, choose **Open audience window**, then **Show slides**.
4. Select **End presentation** to close the audience window, release the microphone and return to the deck.

If the audience window disconnects, select **Retry audience**, check which window you’re sharing and choose **Show slides** again. Rehearse on your presenting device and check the shared image.

## Work offline and manage saved copies

While online, wait for **Ready**. Select the toolbar status to check that the speech files have been cached. The initial speech download is about 53 MiB.

- **Text scripts** — VoiceDeck remembers one script and your place by default. In **Display settings**, turn off **Remember script** to remove the saved copy while keeping the text on screen. **Clear saved script** removes both.
- **Slide decks** — A new deck lasts only for the session unless you choose **Save on this device**. This keeps one deck, your note edits and your place in this browser profile. **Clear saved deck** removes it separately from your script.
- **Offline presentations** — After saving the deck, select **Prepare offline** and wait for **Presentation ready offline**. Before leaving Wi-Fi, disconnect and reopen VoiceDeck in the same browser profile. Choose **Open slide deck → Resume** and check your slides.

Anyone using the same browser profile can read saved copies. Clear them on shared computers. Keep your originals because private browsing or clearing site data can remove local copies.

## More information

[Build and self-host VoiceDeck](docs/SELF_HOSTING.md) · [Browser test results](docs/RELEASE.md#m9-browser-results) · [Known issues](docs/ROADMAP.md) · [Changelog](docs/CHANGELOG.md)

## Credits and license

VoiceDeck starts from [Shiraz Kanga’s teleprompter fork](https://github.com/skanga/voice-activated-teleprompter), derived from [Julien Lecomte’s Voice-Activated Teleprompter](https://github.com/jlecomte/voice-activated-teleprompter). See the [MIT license](LICENSE). The speech runtime, [English model](https://huggingface.co/desh2608/icefall-asr-librispeech-pruned-transducer-stateless7-streaming-small) and other dependencies retain their own licenses. See [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and [the pinned installer](setup-offline.mjs).
