# Voice commands for VoiceDeck

Presenters can give short instructions while reading notes, improvising or answering questions. The same controls work in Rehearse and Present. Recognition runs locally with sherpa-onnx. No command markers belong in the notes.

## Presenter controls

In Display, choose Natural (default), VoiceDeck prefix, or Off. In Natural mode, leave about half a second of quiet before and after each instruction. Keep speaking normally when reading the notes. Say “VoiceDeck, next slide” to override a phrase that appears in the notes. Use prefix mode when discussing the controls or taking questions in a noisy room. Anyone audible to the microphone can issue commands.

| Say | Effect |
| --- | --- |
| Next slide | Move forward one included slide |
| Previous slide | Move back one included slide |
| First slide or First page | Jump to the beginning |
| Last slide | Jump to the end |
| Go to slide five | Jump by original slide number |
| Go back two slides | Move back by that many included slides |
| Skip ahead three slides | Move forward by that many included slides |
| Return to where we were | Restore the reading position saved before the last jump |
| Hold this slide | Keep following notes while suspending automatic navigation on this slide |
| Cancel advance | Cancel a pending cut and hold here |
| Auto advance on | Release a hold and enable automatic cuts |
| Auto advance off | Keep tracking with manual or spoken navigation |
| Pause scrolling | Stop following notes but keep listening for commands |
| Resume scrolling | Follow notes from the saved place |
| Let’s take some questions | Bookmark the slide and reading state and enter Q&A |
| Let’s resume the presentation | Return to the Q&A bookmark and restore the prior settings |

“Next slide please”, “go back one slide” and “go to the last slide” are also natural ways to navigate. Missing, excluded and out-of-range targets leave the slide unchanged. Navigation never wraps.

## How pauses affect commands

Say “first page” on its own to return to the beginning. In “We are currently on the first page of the deck”, the same words stay in the narration. VoiceDeck still checks the recognized phrase against the commands, personal alternatives and current and following notes. A pause by itself cannot move the presentation.

In Natural mode VoiceDeck measures quiet in microphone samples. It allows the first cue after 160 ms of quiet at startup and looks for 250 ms before later cues. It waits for roughly 260–400 ms after speech, allowing more time in background noise. The detected speech must last 100 ms to four seconds. If a recognized command lacks a pause, the private test and live feedback suggest pausing. A spoken “VoiceDeck” prefix explicitly signals intent and bypasses the pause and note checks.

Once the microphone detects a break, the worker can supply up to one second of silent audio to finish the existing decoder's lookahead. Only a final result can act. Added audio never counts toward a microphone pause or the 700 ms slide-ending fallback. The spotter also checks directions heard as “slight” against similar phrases such as “first line”. Both models still run locally.

For Next, Previous, First and Last, the worker can use part of the pause to start checking the audio. A partial transcript can never move the slide. An audio correction still needs two matching results at different alignments. See [Firefox timing and accuracy](FIREFOX_PERFORMANCE.md).

Background speakers can mask a pause or say a valid command. A literal personal alternative spoken in isolation still counts. For noisy discussions, use **VoiceDeck prefix** or **Off**. See the [paired benchmark](COMMAND_PAUSE_BENCHMARK.md) for the limits measured with recorded and synthesized speech.

## Check your microphone and commands

To check commands **while navigating**, choose **Display → Show live feedback → Done**. The presenter briefly sees the words, any audio match, the decision and the current slide number. If Auto just moved the slide, VoiceDeck explains why it skipped a second advance. Feedback is off by default and only lasts for this session. Use **Hide live feedback** to turn it off. Share only the audience window.

In Present or Rehearse, open **Display → Test voice commands** while the microphone is running. Say “next slide” and watch the private readout. It shows the latest words from the recognizer and whether the command matched. The test suspends tracking and voice navigation. It never sends recognized speech to the audience.

For a short instruction starting with “next”, “previous”, “first” or “last”, VoiceDeck can check the sound of the phrase a second time. If **Heard** says “NEXT LAND” and **Audio match** says “NEXT SLIDE”, check the line below for the decision. The two recognizers must agree on the direction. A transcript of “next land” alone never authorizes a move unless you explicitly assigned that phrase. Both the heard words and the command are checked against the notes in Natural mode.

- If recognition stays in progress, pause and check for background speech.
- If the words appear in the notes, try “advance one slide” or prefix the instruction with “VoiceDeck”.
- In Natural mode, choose a direction for an unrecognized phrase and select **Use …** to add it. The private test keeps the slides still.

Select **End voice test** and **Done** before trying the command for real. The readout clears when you leave the test.

## Personal slide command alternatives

1. Choose **Display** and set **Voice commands** to **Natural**. Select **End voice test** if the private test is running.
2. Under **Slide command alternatives**, select **Next**, **Previous**, **First** or **Last**.
3. Enter the words shown after **Heard** and select **Add phrase**. Repeat for any other readings of that command. Choose a different direction before adding phrases for it.
4. Select **Done**. Keep saying the original command.

These example phrases only become commands if you add them.

| Direction | Example words VoiceDeck might hear |
| --- | --- |
| Next | “next line”, “next night” |
| Previous | “previous low”, “grievous light”, “pestleigh”, “grievously” |
| First | “first light” |
| Last | “last night” |

Choose phrases carefully. Saying a registered phrase literally on its own can move the slides. A mention within a longer sentence does not count. While following notes, VoiceDeck protects both the registered words and the matching command in the current and following notes. **VoiceDeck prefix** and **Off** ignore personal phrases.

Use two to five words or one distinctive word of at least six letters. Single words from existing commands, numbers, negatives and built-in instructions are reserved. Each phrase can have only one direction. To change a direction, remove that phrase and add it again.

By default, the list clears when you leave Present or Rehearse. **Remember on this device** saves only the phrases you added and their directions in this browser profile for use across decks. Other people using that profile can see and use them. Uncheck it to delete the saved list while keeping the current session active. Remove an individual phrase at any time. No audio or recognition history is saved.

## How commands interact with reading

1. Classify complete phrases before updating either reading matcher. Hold possible command fragments until recognition settles. Release ordinary speech and respect scripted mentions on the current and following slides. Avoid single words like “next”, “back”, “stop” and “pause”.
2. Route commands through the existing navigation and audience path. Retire stale recognition after a jump. Combine a spoken next with an automatic transition at the end of a note. Cancel by button or Escape when timing is tight. A spoken cancellation can only prevent a cut if recognition starts before the countdown expires.
3. Keep feedback private. While paused, in Q&A or listening on a slide without notes, indicate that only commands are active. Space or the microphone Pause button stops listening altogether. A blank audience window stays blank.
4. Keep the Q&A bookmark independent of navigation history. During questions, ignore conversation for reading progress and suspend automatic cuts. Allow browsing. Repeated entry must preserve the original bookmark. Offer a manual way to return. Bookmarks last for this presentation session.

## Release checks

See the [live browser results](../README.md#live-browser-tests) for the latest passing run and the [test guide](../tests/decks/README.md#voice-commands) for the recordings and checks.

Play a recording of every command through the real offline recognizer in Firefox, Chrome, Edge and Safari. The suite checks each command separately, then keeps one 48 kHz microphone open for “advance one slide”, “next slide” twice, “first slide” and “last slide”. The expected slide numbers are 2, 3, 4, 1 and 7. It also checks “next slide” with three additional voices and requires zero advances on 18 similar phrases and mentions, including “first light” and “last night”. It then replays six of the same recordings with explicit assignments across all four directions and checks that each moves to the expected slide exactly once. Separate tests replay single-word recognition results, check the optional saved list, and prevent conflicting assignments. It checks each action, including the hold from “cancel advance”. The separate controlled tests exercise the precise timing of cancellation during the countdown. Include revised hypotheses, scripted and conversational mentions, duplicate events, pending and completed automatic cuts, changes in cursor position and Q&A restoration. Check presenter and audience pixels and ensure the audience never receives notes. Run the seven-slide paused and continuous audio tests separately. Require six synchronized advances per run, each under two seconds with none early.

Future options include blanking and restoring the audience view, timer controls, text sizing and standalone script controls. Keep ending a presentation and stopping the microphone under direct user control.
