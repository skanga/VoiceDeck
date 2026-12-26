# Voice commands for VoiceDeck

Presenters can give short instructions while reading notes, improvising or answering questions. The same controls work in Rehearse and Present. Recognition runs locally with sherpa-onnx. No command markers belong in the notes.

## Presenter controls

In Display, choose Natural (default), VoiceDeck prefix, or Off. Say one instruction as a separate phrase and pause briefly for recognition. In Natural mode, say “VoiceDeck, next slide” to override a phrase that appears in the notes. Use prefix mode when discussing the controls or taking questions in a noisy room. Anyone audible to the microphone can issue commands.

| Say | Effect |
| --- | --- |
| Next slide | Move forward one included slide |
| Previous slide | Move back one included slide |
| First slide | Jump to the beginning |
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

## Check your microphone and commands

To check commands **while navigating**, choose **Display → Show live feedback → Done**. The presenter briefly sees the words, any audio match, the decision and the current slide number. If Auto just moved the slide, VoiceDeck explains why it skipped a second advance. Feedback is off by default and only lasts for this session. Use **Hide live feedback** to turn it off. Share only the audience window.

In Present or Rehearse, open **Display → Test voice commands** while the microphone is running. Say “next slide” and watch the private readout. It shows the latest words from the recognizer and whether the command matched. The test suspends tracking and voice navigation. It never sends recognized speech to the audience.

For a short instruction starting with “next”, “previous”, “first” or “last”, VoiceDeck can check the sound of the phrase a second time. If **Heard** says “NEXT LAND” and **Audio match** says “NEXT SLIDE”, check the line below for the decision. The two recognizers must agree on the direction. A transcript of “next land” alone never authorizes a move unless you explicitly assigned that phrase. Both the heard words and the command are checked against the notes in Natural mode.

- If recognition stays in progress, pause and check for background speech.
- If the words appear in the notes, try “advance one slide” or prefix the instruction with “VoiceDeck”.
- In Natural mode, **Use … for Next slide** adds the phrase you just tested to your list of alternatives.

Select **End voice test** and **Done** before trying the command for real. The readout clears when you leave the test.

## Personal alternatives for Next slide

1. Choose **Display** and set **Voice commands** to **Natural**. If the private test is running, select **End voice test**.
2. Under **Next slide alternatives**, enter the words VoiceDeck heard, such as `next line`. Select **Add phrase**.
3. Repeat for `next night` or another phrase, then select **Done**. You can keep saying “next slide”.

Add only phrases you are comfortable using as commands. Saying an alternative literally on its own also advances one slide. A longer sentence containing it does not count. When following notes, VoiceDeck protects both the alternative and “next slide” if either appears in the current or following notes. Prefix mode and Off ignore the list.

Each alternative needs two to five words. Built-in commands cannot be reassigned. Use **Remove** on any entry to forget just that phrase. The list stays in memory only for this presentation or rehearsal and is never sent to the audience.

## Interaction plan

1. Classify complete phrases before updating either reading matcher. Hold possible command fragments until recognition settles. Release ordinary speech and respect scripted mentions on the current and following slides. Avoid single words like “next”, “back”, “stop” and “pause”.
2. Route commands through the existing navigation and audience path. Retire stale recognition after a jump. Combine a spoken next with an automatic transition at the end of a note. Cancel by button or Escape when timing is tight. A spoken cancellation can only prevent a cut if recognition starts before the countdown expires.
3. Keep feedback private. While paused, in Q&A or listening on a slide without notes, indicate that only commands are active. Space or the microphone Pause button stops listening altogether. A blank audience window stays blank.
4. Keep the Q&A bookmark independent of navigation history. During questions, ignore conversation for reading progress and suspend automatic cuts. Allow browsing. Repeated entry must preserve the original bookmark. Offer a manual way to return. Bookmarks last for this presentation session.

## Release checks

Play a recording of every command through the real offline recognizer in Firefox, Chrome, Edge and Safari. The suite checks each command separately, then keeps one 48 kHz microphone open for “advance one slide”, “next slide” twice, “first slide” and “last slide”. The expected slide numbers are 2, 3, 4, 1 and 7. It also checks “next slide” with three additional voices and requires zero advances on 15 similar phrases and mentions, including “first light” and “last night”. It then replays the same recordings of “next line” and “next night” with both alternatives explicitly enabled and checks that each moves one slide. It checks each action, including the hold from “cancel advance”. The separate controlled tests exercise the precise timing of cancellation during the countdown. Include revised hypotheses, scripted and conversational mentions, duplicate events, pending and completed automatic cuts, changes in cursor position and Q&A restoration. Check presenter and audience pixels and ensure the audience never receives notes. Run the seven-slide paused and continuous audio tests separately. Require six synchronized advances per run, each under two seconds with none early.

Future options include blanking and restoring the audience view, timer controls, text sizing, custom aliases and standalone script controls. Keep ending a presentation and stopping the microphone under direct user control.
