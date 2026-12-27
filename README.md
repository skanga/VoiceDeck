# VoiceDeck

**Read your slides at your own pace and keep your speaker notes private.** VoiceDeck is a free, voice-controlled teleprompter and slide presenter that runs in your browser. It follows your speech, scrolls your script or speaker notes, and can advance slides while you keep talking.

**[Open VoiceDeck](https://skanga.github.io/VoiceDeck/)** · No installation or account required · English speech recognition

**Your PowerPoint, PDF, script and speaker notes stay in your browser.** VoiceDeck never uploads them. It recognizes speech on your device without uploading or saving microphone audio. The first visit downloads the app and speech models.

![VoiceDeck presenter view with the current word highlighted in the speaker notes, earlier words dimmed, and Auto on enabled for slide 2 of 3](docs/images/voicedeck.png)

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

Both modes start listening when the slide has notes. Allow microphone access when prompted. If access is denied, use the arrow keys to navigate and select **Retry** when ready. On a slide without notes, VoiceDeck listens for commands if they are enabled. With commands off, use the navigation controls.

The underline follows your place in the notes. Click a word to reposition, use **Space** to pause or resume listening, and press **Page Up** or **Page Down** to change slides.

**Auto on** starts each presentation. When the underline reaches the last word of the note as you speak, the next slide follows automatically. You can pause or keep speaking. Select **Cancel advance** during the brief countdown to stay on the slide. Press **Page Down** or click **→** once when you’re ready to move on.

Click **Auto on** to switch to manual navigation. If VoiceDeck loses your place, click a word to resume tracking there. The last slide stays on screen until you finish.

**[Voice commands](docs/VOICE_COMMANDS.md)** work in Present and Rehearse. In Natural mode, leave about half a second of quiet before and after a command. Say “next slide”, “go to slide five” or “let’s take some questions”. Say “let’s resume the presentation” to return to your place after Q&A. Choose Natural, VoiceDeck prefix or Off under Display. Pause scrolling keeps the microphone listening for commands. Press Space to stop listening. If you need to say a command that appears in your notes, start with “VoiceDeck”, as in “VoiceDeck, next slide”.

To see what VoiceDeck heard while you present, select **Display → Show live feedback → Done**. Only the presenter sees the recognition result and slide number. **Test voice commands** lets you practice without moving slides. When the local keyword model confirms a direction, **Audio match** shows the command alongside the original words. Select **End voice test** to resume presenting.

If VoiceDeck consistently hears different words, open **Display** in **Natural** mode. Under **Slide command alternatives**, choose **Next**, **Previous**, **First** or **Last**. Type the words you see in **Heard**, select **Add phrase**, then **Done**. For example, you can assign “first light” to First slide. Saying those words literally on their own can also trigger the command. Select **Remember on this device** to keep these phrases across presentations in this browser profile. Otherwise, they clear at the end of the session. See [personal alternatives](docs/VOICE_COMMANDS.md#personal-slide-command-alternatives).

### Show only the slides

1. Select **Present**. Check that **Live** appears and the audience window shows the right slide. If a popup was blocked, allow popups and choose **Retry audience**, then **Show slides**.
2. Move **VoiceDeck Audience** to your projector or share **only that window** in your meeting. VoiceDeck does not start screen sharing. Sharing your whole screen can reveal your notes.
3. Use **Blank** to hide the slide while navigating privately. Select **Show slides** to resume. To switch from private practice without leaving the current slide, choose **Open audience window**, then **Show slides**.
4. Select **End presentation** to close the audience window, release the microphone and return to the deck.

If the audience window disconnects, select **Retry audience**, check which window you’re sharing and choose **Show slides** again. Rehearse on your presenting device and check the shared image.

## Work offline and manage saved copies

While online, wait for **Ready**. Select the toolbar status to check that the speech files have been cached. The initial speech download is about 53 MiB.

- **Text scripts** — VoiceDeck remembers one script and your place by default. In **Display settings**, turn off **Remember script** to remove the saved copy while keeping the text on screen. **Clear saved script** removes both.
- **Personal slide commands** — By default, added phrases clear when you leave Present or Rehearse. Select **Remember on this device** to keep your chosen phrases and directions for other decks in this browser. Uncheck it to delete the saved list.
- **Slide decks** — A new deck lasts only for the session unless you choose **Save on this device**. This keeps one deck, your note edits and your place in this browser profile. **Clear saved deck** removes it separately from your script.
- **Offline presentations** — After saving the deck, select **Prepare offline** and wait for **Presentation ready offline**. Before leaving Wi-Fi, disconnect and reopen VoiceDeck in the same browser profile. Choose **Open slide deck → Resume** and check your slides.

Anyone using the same browser profile can read saved copies. Clear them on shared computers. Keep your originals because private browsing or clearing site data can remove local copies.

<!-- live-speech:start -->
## Live browser tests

**All 84 automatic advances passed** on 2026-12-27. No slide advanced early, and every audience image matched the presenter’s slide. Speaker notes stayed private.

All 16 [voice commands](docs/VOICE_COMMANDS.md) passed on each of the 7 targets using synthesized English speech through the live microphone input and sherpa-onnx. On each target, “next slide” worked with 4 voices and 18 similar phrases caused no advances. Five consecutive commands also moved the presenter and audience together without restarting the microphone. Six personal phrases moved the slides as assigned across all four directions only after opt-in.

Times are in milliseconds. The two speech columns show the slowest audience update across six advances. Both screens must advance in under 2,000 ms after the last word. The command column shows the longest wait from the end of a recording to the final recognition result across all 16 commands.

| Browser | Paused speech | Continuous speech | Slowest command |
| --- | ---: | ---: | ---: |
| Firefox · Linux | 1,043.5 | 994.8 | 443 |
| Firefox · Windows | 1,071.5 | 1,040.8 | 478 |
| Chrome · Windows | 1,029.0 | 1,001.0 | 477 |
| Edge · Windows | 1,042.1 | 1,001.4 | 483 |
| Safari · Intel Mac, macOS 15 | 1,042.5 | 1,020.8 | 519 |
| Safari · Apple silicon, macOS 15 | 1,143.5 | 1,004.8 | 530 |
| Safari · Apple silicon, macOS 26 | 1,030.5 | 1,041.8 | 464 |

The test plays synthetic speech through a virtual microphone on a seven-slide deck. It pauses and resumes the microphone between slides, then repeats with one continuous recording.

[Last passing run](https://github.com/skanga/VoiceDeck/actions/runs/52085643969) · [Release `d7cdcd80`](https://github.com/skanga/VoiceDeck/commit/d7cdcd80e46bca1948d221a300db5bbc09998fa2) · sherpa-onnx v2.0.4
<!-- live-speech:end -->

## More information

[Build and self-host VoiceDeck](docs/SELF_HOSTING.md) · [Release checks](docs/RELEASE.md) · [Firefox performance](docs/FIREFOX_PERFORMANCE.md) · [Command accuracy](docs/COMMAND_PAUSE_BENCHMARK.md) · [Known issues](docs/ROADMAP.md) · [Changelog](docs/CHANGELOG.md)

## Credits and license

VoiceDeck is inspired by [Julien Lecomte’s Voice-Activated Teleprompter](https://github.com/jlecomte/voice-activated-teleprompter). It is covered by the [MIT license](LICENSE). The speech runtime, [English model](https://huggingface.co/desh2608/icefall-asr-librispeech-pruned-transducer-stateless7-streaming-small) and other dependencies retain their own licenses. See [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and [the pinned installer](setup-offline.mjs).
