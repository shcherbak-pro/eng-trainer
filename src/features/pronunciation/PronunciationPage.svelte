<script lang="ts">
  import { afterUpdate, beforeUpdate, onDestroy, onMount, setContext, tick } from 'svelte';
  import { writable } from 'svelte/store';
  import Disclosure from './Disclosure.svelte';
  import { expanded, layoutContext, layoutNames, layouts, type LayoutActivity } from './layoutPreferences';
  import type { ContentCatalog } from '../../content/catalog';
  import Button from '../../shared/ui/Button.svelte';
  import Icon from '../../shared/ui/Icon.svelte';
  import Notice from '../../shared/ui/Notice.svelte';
  import { settings } from '../../state/settings';
  import { DEFAULT_REFERENCE_RATE, readVoiceIdentity } from '../../state/referencePreferences';
  import RecognitionComparison from './RecognitionComparison.svelte';
  import SpeechTiming from './SpeechTiming.svelte';
  import Intonation from './intonation/Intonation.svelte';
  import SelfListening from './SelfListening.svelte';
  import { createSelfListening } from './selfListening';
  import { createShadowing } from './shadowing';
  import ShadowingControls from './ShadowingControls.svelte';
  import { targetRevisionInput } from './spokenTarget.js';
  import ReferenceControls from './ReferenceControls.svelte';
  import ConnectedSpeech from './connected/ConnectedSpeech.svelte';
  import { CONNECTED_LESSONS, markedPhrase, type ConnectedLesson, type ConnectedMode } from './connected/lessons';
  import StressTraining from './stress/StressTraining.svelte';
  import { STRESS_LESSONS, validLesson, type StressLesson, type StressMode } from './stress/lessons';
  import { lessonItem, matchesLesson, type CatalogReference } from './lessonReference';
  import RhythmTraining from './rhythm/RhythmTraining.svelte';
  import { RHYTHM_LESSONS, thoughtGroups } from './rhythm/lessons';
  import PhoneticTraining from './phonetic/PhoneticTraining.svelte';
  import { PHONETIC_EXERCISES, type PhoneticWord } from './phonetic/exercises';
  import { browserCaptureEnvironment, createRecorder } from './capture/capture';
  import { MAX_SECONDS } from './capture/levels';
  import { MODEL, RUNTIME, TOTAL_BYTES } from './models/pinned';
  import { KIND_LABELS, practiceGroups, wordCount } from './practiceItems';
  import { mayOfferDownload } from './downloadLocation';
  import { CONTENT_LICENCES_URL, LICENCE_NOTICES, REPORT_ADDRESS, TESTED_BROWSERS } from './previewGuide';
  import { runtimeWasmUrl, workerModuleUrl, workletModuleUrl } from './recognition/assets';
  import { createBrowserModelStorage, createBrowserRecognizer } from './recognition/localMl';
  import { createReferenceSpeech, type ReferenceSpeech, type ReferenceState } from './referenceSpeech';
  import { createPracticeSession, type PracticeSession, type PracticeState } from './session';

  export let catalog: ContentCatalog;
  /** Tests pass their own session. The application leaves this out. */
  export let createSession: (() => PracticeSession) | undefined = undefined;
  /** Tests pass their own reference voice. The application leaves this out. */
  export let createReference: (() => ReferenceSpeech) | undefined = undefined;

  const VERSION_LABELS: Record<(typeof __ENG_VERSION_LINKS__)[number]['product'], string> = {
    'stable-v2': 'Open the stable version',
    'legacy-v1': 'Open the previous version (v1)',
    'experimental-v3': 'Open the experimental version'
  };

  // The reference: the text to say, read aloud by a voice of this device, or not at all.
  let state: PracticeState;
  const voice = (createReference ?? createReferenceSpeech)();
  const listening = createSelfListening(voice, (): boolean =>
    !shadow.active() && document.visibilityState !== 'hidden' && state.phase !== 'starting' &&
    state.phase !== 'recording' && state.phase !== 'recognizing');
  // A separate suspended context lets model-free practice leave a prepared Echo recorder alone.
  const shadow = createShadowing(createRecorder(browserCaptureEnvironment(workletModuleUrl)), voice, listening, canShadow);
  // The method is a page choice. It survives revocation of an individual attempt.
  let shadowing = false;
  const reference = listening.reference;
  let referenceState: ReferenceState;
  const forgetReference = reference.subscribe((next) => {
    if (referenceState && (referenceState.selectedId !== next.selectedId || referenceState.rate !== next.rate)) {
      if (shadow.active()) shadow.cancel('The reference changed. Check your voice settings and try again.');
      if (shadowing) listening.discard();
    }
    referenceState = next;
  });
  $: reference.configure({ referenceVoice: $settings.referenceVoice ?? '', referenceRate: $settings.referenceRate ?? DEFAULT_REFERENCE_RATE });
  $: savedVoice = readVoiceIdentity(referenceState.preferredId);

  function browserSession(): PracticeSession {
    // Offered on this computer's loopback address and on the approved deployment, nowhere else.
    const downloadOffered = mayOfferDownload(window.location);
    return createPracticeSession({
      recognizer: createBrowserRecognizer({ runtimeWasmUrl, workerModuleUrl, mayDownload: () => downloadOffered }),
      modelStorage: createBrowserModelStorage(),
      recorder: createRecorder(browserCaptureEnvironment(workletModuleUrl)),
      downloadOffered,
      listening,
      timingScope: () => timingScope,
      // A reference that still plays would be recorded: it ends before the microphone is asked for.
      stopPlayback: () => reference.stop()
    });
  }

  const session = (createSession ?? browserSession)();
  const unsubscribe = session.subscribe((next) => {
    if (next.working === 'removal' || (state?.installed && !next.installed)) shadow.leave();
    if ($shadow.phase === 'off') shadowing = false;
    if (shadowing && state && state.chosenMicrophone !== next.chosenMicrophone) {
      shadow.cancel();
      listening.discard();
    }
    state = next;
  });

  $: groups = practiceGroups(catalog);
  let groupId = '';
  let position = 0;
  $: group = groups.find((item) => item.id === groupId) ?? groups[0];
  $: item = group?.items[Math.min(position, group.items.length - 1)];
  /** Which of the entry's spoken forms is chosen. The first one is the entry as a whole. */
  let variantIndex = 0;
  $: variant = item?.variants[Math.min(variantIndex, item.variants.length - 1)];
  /** One word is asked for: the screen says "word", and the recording is prepared as a word. */
  type Activity = 'practice' | 'phonetic' | 'rhythm' | 'stress' | 'connected-speech';
  let activity: Activity = 'practice';
  $: training = activity === 'phonetic';
  let rhythmId = RHYTHM_LESSONS[0].id;
  let rhythmStage: 'listen' | 'groups' | 'whole' = 'listen';
  let guidanceHidden = false;
  let verifiedKey = '';
  let checkingLesson = false;
  let revisionRequest = 0;
  let lessonSelector: HTMLSelectElement;
  let recordingSection: HTMLElement | undefined;
  $: definition = RHYTHM_LESSONS.find(lesson => lesson.id === rhythmId)!;
  $: rhythmItem = activity === 'rhythm' ? lessonItem(groups, definition) : undefined;
  $: rhythmKey = rhythmItem ? targetRevisionInput(rhythmItem.target) : '';
  // Equivalent catalog replacements have the same canonical input.
  $: void verifyRhythm(rhythmKey, definition);
  $: parts = rhythmItem && rhythmKey === verifiedKey ? thoughtGroups(rhythmItem.target.text, definition.cuts) : [];

  async function verifyRhythm(key: string, lesson: typeof definition): Promise<void> {
    const request = ++revisionRequest;
    verifiedKey = '';
    checkingLesson = Boolean(key);
    if (rhythmStage !== 'whole' || !pendingMethod) {
      rhythmStage = 'listen';
      guidanceHidden = false;
    }
    if (!key || !rhythmItem) return;
    try {
      if (await matchesLesson(lesson, rhythmItem) && request === revisionRequest) verifiedKey = key;
    } catch {
      // Without a verified revision the lesson stays unavailable.
    } finally {
      if (request === revisionRequest) checkingLesson = false;
    }
  }

  function selectLesson(id: string, continuous = false): void {
    if (continuous) changeTarget();
    else resetExercise();
    rhythmId = id;
  }

  let stressLesson = STRESS_LESSONS[0];
  const layoutActivity = writable<LayoutActivity>('practice');
  setContext(layoutContext, layoutActivity);
  let scope: LayoutActivity;
  $: scope = activity === 'stress' ? (stressLesson.section === 'word' ? 'word-stress' : 'sentence-stress') : activity;
  $: { layouts.hydrate(scope); layoutActivity.set(scope); }

  function applyLayout(select: HTMLSelectElement) {
    if (select.value === 'reset') layouts.change(scope, 'reset');
    else layouts.change(scope, 'all', select.value === 'expand');
    select.value = '';
  }
  let stressSituation = 0;
  let stressMode: StressMode = 'learn';
  let stressPanel: StressTraining;
  let connectedLesson = CONNECTED_LESSONS[0];
  let connectedMode: ConnectedMode = 'learn';
  let connectedPanel: ConnectedSpeech;

  // Stress and Connected Speech share one active whole-phrase reference.
  // Recheck only when its source or canonical input changes.
  let guideRequest = 0;
  let verifiedGuide = '';
  let checkingGuide = false;
  $: guideSource = activity === 'connected-speech' ? connectedLesson.source : activity === 'stress' ? stressLesson.source : null;
  $: guideCatalog = guideSource && 'entryId' in guideSource ? guideSource : null;
  $: guideItem = guideCatalog ? lessonItem(groups, guideCatalog) : undefined;
  $: guideInput = guideItem ? targetRevisionInput(guideItem.target) : '';
  $: void verifyGuide(guideInput, guideCatalog);
  $: guideText = guideSource && 'text' in guideSource ? guideSource.text :
    guideItem && verifiedGuide === guideInput ? guideItem.target.text : '';
  $: stressSentence = activity === 'stress' && guideText && validLesson(stressLesson, guideText) ? guideText : '';
  $: stressTarget = stressSentence ? guideInput || JSON.stringify(['teaching', stressLesson.id, stressSentence]) : null;
  $: stressSpeak = stressMode === 'speak' && Boolean(stressTarget);
  $: connectedPhrase = activity === 'connected-speech' && guideText && markedPhrase(connectedLesson, guideText).length ? guideText : '';
  $: connectedSpeak = connectedMode === 'speak' && Boolean(connectedPhrase);

  async function verifyGuide(input: string, source: CatalogReference | null) {
    const request = ++guideRequest;
    verifiedGuide = '';
    checkingGuide = Boolean(input);
    if (!input || !source || !guideItem) return;
    try {
      if (await matchesLesson(source, guideItem) && request === guideRequest) verifiedGuide = input;
    } catch {
      // An unverified catalog revision leaves this lesson unavailable.
    } finally {
      if (request === guideRequest) checkingGuide = false;
    }
  }

  function selectConnected(lesson: ConnectedLesson, mode: ConnectedMode) {
    if (lesson === connectedLesson && mode === connectedMode) return;
    changeTarget();
    if (lesson !== connectedLesson) connectedLesson = lesson;
    connectedMode = mode;
  }

  function selectStress(lesson: StressLesson, situation: number, mode: StressMode) {
    if (lesson === stressLesson && situation === stressSituation && mode === stressMode) return;
    changeTarget();
    if (lesson !== stressLesson) stressLesson = lesson;
    stressSituation = situation;
    stressMode = mode;
  }

  function nextResult(): void {
    if (activity === 'connected-speech') { connectedPanel.nextLesson(shadowing); return; }
    if (activity === 'stress') { stressPanel.nextLesson(shadowing); return; }
    if (activity === 'rhythm') {
      selectLesson(RHYTHM_LESSONS[(RHYTHM_LESSONS.indexOf(definition) + 1) % RHYTHM_LESSONS.length].id, shadowing);
      lessonSelector.focus();
    } else if (training) nextPhonetic?.();
    else step(1);
  }

  function openRecordingControls(): void {
    if (!shadowing && state.phase !== 'ready' && !busy) {
      const method = recordingSection?.querySelector<HTMLElement>('[data-method="shadowing"]:enabled');
      (method ?? document.getElementById('speech-model'))?.focus();
    }
    else (recordingSection?.querySelector<HTMLElement>('[data-action="record"], [data-action="start-shadowing"]:enabled, [data-action="stop"]:enabled, [data-action="cancel"]') ??
      recordingSection?.querySelector<HTMLElement>('[data-method="shadowing"]'))?.focus();
  }
  let phoneticMode: 'learn' | 'listen' | 'speak' = 'learn';
  let phoneticWord: PhoneticWord = PHONETIC_EXERCISES[0].words[0];
  let nextPhonetic: (() => void) | undefined;
  $: selectedReference = activity === 'connected-speech' ? connectedPhrase :
    activity === 'stress' ? stressSentence : activity === 'rhythm' ? rhythmItem?.target.text ?? '' : training ? phoneticWord.text : variant?.target.text ?? '';
  $: restriction = activity === 'practice' ? variant?.referenceUnavailable :
    activity === 'rhythm' ? rhythmItem?.variants[0].referenceUnavailable : training ? undefined : guideItem?.variants[0].referenceUnavailable;
  $: oneWord = training || (activity === 'practice' && variant ? wordCount(variant.target.text) === 1 : false);
  $: recordingTarget = activity === 'connected-speech' ? (connectedPhrase ? guideInput : null) :
    activity === 'stress' ? stressTarget : activity === 'rhythm' ? (parts.length ? rhythmKey : null) : training ? phoneticWord : variant ? targetRevisionInput(variant.target) : null;
  $: timingKey = connectedSpeak ? JSON.stringify(['connected-speech', connectedLesson.id, guideInput]) :
    stressSpeak ? JSON.stringify(['stress', stressLesson.section, stressLesson.id, stressSituation, stressTarget]) : activity === 'rhythm' && parts.length ? JSON.stringify(['rhythm', rhythmId, rhythmKey]) :
    activity === 'practice' && group?.id.startsWith('phrases:') && variant && wordCount(variant.target.text) > 1 ? recordingTarget : null;
  $: timingScope = timingKey ? Symbol() : null;
  // The existing whole-phrase scopes already exclude words, verbs and written exercises.
  $: phrasePractice = Boolean(timingKey && recordingTarget && !oneWord && (activity !== 'rhythm' || rhythmStage === 'whole'));
  let installing = false;
  $: methodLocked = installing || asking || state.working !== null || state.phase === 'checking' ||
    state.phase === 'loading' || state.phase === 'installing' || echoBusy;
  function canShadow(): boolean {
    return phrasePractice && !methodLocked && !restriction && document.visibilityState !== 'hidden';
  }
  function chooseMethod(simultaneous: boolean) {
    if (!phrasePractice || simultaneous === shadowing || (simultaneous && methodLocked)) return;
    resetExercise();
    shadowing = simultaneous;
    if (simultaneous) {
      rememberTarget();
      void shadow.prepare();
    }
  }
  function rememberTarget() {
    recordedFor = { scope, target: recordingTarget, oneWord, timingScope };
  }
  function startShadowing(event: MouseEvent) {
    if (!event.isTrusted || !shadowing || !canShadow() || chosenMissing) return;
    void shadow.start(selectedReference, state.chosenMicrophone, referenceState.selectedId).then(() => {
      if (shadow.active()) void session.refreshMicrophones();
    });
  }
  // Keep the context through completion or cancellation, while a comparison can still exist.
  // The session owns the attempt generation and rejects late grants and Worker replies on cancel.
  let recordedFor: { scope: LayoutActivity; target: typeof recordingTarget; oneWord: boolean; timingScope: symbol | null } | null = null;
  $: if (recordedFor && (recordedFor.scope !== scope || recordedFor.target !== recordingTarget ||
    (activity === 'rhythm' && rhythmStage !== 'whole') ||
    recordedFor.oneWord !== oneWord || recordedFor.timingScope !== timingScope)) changeTarget();

  // Carry only the selected method through verification. All audio, including
  // a pending Stop, belongs to the old target and is revoked synchronously.
  let pendingMethod: LayoutActivity | null = null;
  function changeTarget(): void {
    const selected = shadowing && (recordedFor?.scope ?? pendingMethod);
    if (!selected) return resetExercise();
    pendingMethod = selected;
    recordedFor = null;
    shadow.clearTarget();
    reference.stop();
  }
  $: if (pendingMethod && !checkingGuide && !checkingLesson) {
    finishTransition(shadowing && pendingMethod === scope && phrasePractice && !restriction && !methodLocked);
  }
  function finishTransition(resume: boolean) {
    if (!resume) return resetExercise();
    pendingMethod = null;
    rememberTarget();
  }
  function cancelContinuation(): void {
    if (pendingMethod === 'rhythm') {
      rhythmStage = 'listen';
      guidanceHidden = false;
    }
    pendingMethod = null;
  }
  function resetExercise(): void {
    shadowing = false;
    cancelContinuation();
    recordedFor = null;
    waitingForSilence = false;
    shadow.leave();
    session.cancel();
    session.clearOutcome();
    reference.stop();
  }
  function switchActivity(next: Activity): void {
    if (activity === next) return;
    resetExercise();
    activity = next;
    if (next === 'connected-speech') { connectedLesson = CONNECTED_LESSONS[0]; connectedMode = 'learn'; }
    if (next === 'stress') { stressLesson = STRESS_LESSONS[0]; stressSituation = 0; stressMode = 'learn'; }
    phoneticMode = 'learn';
  }
  function phoneticChange(mode: 'learn' | 'listen' | 'speak', word: PhoneticWord): void {
    resetExercise();
    phoneticMode = mode;
    phoneticWord = word;
  }
  $: saying = oneWord ? 'word' : 'phrase';

  let seconds = 0;
  /** The recent peak of the sound that arrives, from 0 to 1. Read while recording. */
  let level = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  /** Below this the microphone delivers next to nothing. The same level as the recorder's silence limit. */
  const QUIET_LEVEL = 0.02;
  /** The level is read this often. */
  const LEVEL_EVERY_MS = 100;
  /** A pause between words is not "no sound": the screen says so only after this long without any. */
  const QUIET_AFTER_TICKS = 20;
  let quietTicks = 0;
  let soundArrived = false;
  /** What the screen says about the input: nothing arrived yet, sound arrives, or none for two seconds. */
  $: inputState = quietTicks >= QUIET_AFTER_TICKS ? 'quiet' : soundArrived ? 'sound' : 'waiting';
  /** The bar is in decibels, from -60 to 0, because loudness is heard that way. It is a level, not a mark. */
  $: levelShown = level <= 0.001 ? 0 : Math.max(0, Math.min(1, (20 * Math.log10(level) + 60) / 60));
  $: recording = state.phase === 'recording';
  /** A choice is offered once the browser gives the microphones their names, which it does after the first permission. */
  $: named = state.microphones.filter((device) => device.label !== '');
  /** The chosen microphone is not in the browser's list any more. The choice stays: the learner changes it, nobody else. */
  $: chosenMissing = state.chosenMicrophone !== null && !state.microphones.some((device) => device.deviceId === state.chosenMicrophone);
  const oneDecimal = (value: number): string => value.toFixed(1);
  let microphoneSelect: HTMLSelectElement | undefined;
  // The list changes when a device comes or goes, and a browser then shows its first entry. The control must
  // keep showing the learner's choice, so it is set again after every change of the screen.
  afterUpdate(() => {
    const chosen = state.chosenMicrophone ?? '';
    if (microphoneSelect && microphoneSelect.value !== chosen) microphoneSelect.value = chosen;
  });
  // Keep keyboard focus in Echo when a state change removes the focused button.
  // Never pull it back from a learner who has moved to another control.
  let echoActions: HTMLDivElement | undefined;
  let previousControl: Element | null;
  beforeUpdate(() => {
    previousControl = echoActions?.contains(document.activeElement) ? document.activeElement : null;
  });
  afterUpdate(() => {
    if (previousControl && !previousControl.isConnected && document.activeElement === document.body &&
        document.visibilityState !== 'hidden' && echoActions?.isConnected) {
      echoActions.querySelector<HTMLButtonElement>('[data-action="record"], [data-action="cancel"]')?.focus();
    }
  });

  $: echoBusy = state.phase === 'starting' || state.phase === 'recording' || state.phase === 'recognizing';
  $: busy = echoBusy || $shadow.busy;
  $: modelLoaded = state.phase === 'ready' || echoBusy;

  const megabytes = (bytes: number): string => (bytes / 1_000_000).toFixed(1);
  /** A size as people read it: megabytes, or gigabytes for a browser's limit. */
  const size = (bytes: number): string => (bytes >= 1_000_000_000 ? `${(bytes / 1_000_000_000).toFixed(1)} GB` : `${megabytes(bytes)} MB`);

  $: installation = state.installation;
  $: storage = state.storage;
  $: capacity = storage?.capacity ?? null;
  /** A check of every file found something wrong, or a loading refused the files. */
  $: filesDamaged = Boolean(state.fileProblems?.length);
  /** Files that are in the model cache and that this build will never use. */
  $: leftovers = Boolean(installation && (installation.state === 'incomplete' || installation.state === 'damaged' || installation.otherBytes > 0)) || filesDamaged;
  $: settled = state.phase === 'no-model' || state.phase === 'ready';
  /** A download is offered: the files are not here, this page may download, and no other request runs. */
  $: canOffer = state.phase === 'no-model' && !state.installed && state.downloadOffered;
  /** Whether this browser can make sure that only one tab changes the model cache. Where it cannot, no change is offered. */
  $: coordinated = storage?.canCoordinate !== false;

  let installDialog: HTMLDialogElement | undefined;
  let installCancel: HTMLButtonElement | undefined;
  /** The question before a download is open. */
  let asking = false;
  /** The learner's own statement about a backup file. The application cannot check it. */
  let acknowledged = false;

  /**
   * The click on "Download" asks first. The numbers are read again, and the question is
   * shown only when the browser's estimate leaves room. Nothing is requested here.
   */
  async function askToInstall(): Promise<void> {
    if (asking) return;
    await session.refreshStorage();
    if (asking || shadowing) return;
    if (!installDialog || !canOffer || !state.storage?.canCoordinate || state.storage.capacity.state !== 'sufficient') return;
    acknowledged = false;
    asking = true;
    if (typeof installDialog.showModal === 'function') installDialog.showModal();
    else installDialog.setAttribute('open', '');
    await tick();
    installCancel?.focus();
  }

  function closeInstall(): void {
    asking = false;
    acknowledged = false;
    if (!installDialog) return;
    if (typeof installDialog.close === 'function') installDialog.close();
    else installDialog.removeAttribute('open');
  }

  function confirmInstall(): void {
    if (!acknowledged || state.storage?.capacity.state !== 'sufficient') return;
    closeInstall();
    // The one place that gives the learner's confirmation. Loading never passes one.
    installing = true;
    void session.install({ confirmed: true }).finally(() => { installing = false; });
  }

  // The click is the learner's explicit action: the browser is asked here and nowhere else.
  function askForPersistence(): void {
    void session.askForPersistence();
  }

  /** Another phrase: a recording in progress, a reference that plays and the last result belong to the previous one. */
  function choose(nextGroup: string, nextPosition: number, nextVariant = 0): void {
    changeTarget();
    groupId = nextGroup;
    position = nextPosition;
    variantIndex = nextVariant;
  }

  /** Another spoken form of the same entry. */
  function chooseVariant(index: number): void {
    if (!group) return;
    choose(group.id, Math.min(position, group.items.length - 1), index);
  }

  /** The reference is read aloud on the learner's click, never by itself, and never while the microphone is open. */
  function listen(): void {
    if (busy || !variant || variant.referenceUnavailable) return;
    reference.speak(variant.target.text);
  }

  function step(by: number): void {
    if (!group) return;
    choose(group.id, (Math.min(position, group.items.length - 1) + by + group.items.length) % group.items.length);
  }

  let waitingForSilence = false;
  // Ordinary sequential practice reaches the recognizer only through this click.
  function record(): void {
    if (shadowing || shadow.active() || state.phase !== 'ready' || !recordingTarget || (training && phoneticMode !== 'speak') ||
      (activity === 'connected-speech' && !connectedSpeak) ||
      (activity === 'stress' && !stressSpeak) || (activity === 'rhythm' && (!parts.length || rhythmStage !== 'whole'))) return;
    // What the session learns about the text: whether it is one word. Not the word.
    reference.stop();
    waitingForSilence = Boolean(reference.outputPending?.());
    if (waitingForSilence) return; // Only a fresh click can request the microphone.
    recordedFor = { scope, target: recordingTarget, oneWord, timingScope };
    void session.record({ oneWord });
  }

  function hidePage(): void {
    shadowing = false;
    cancelContinuation();
    shadow.leave();
    reference.stop();
    session.pageHidden();
    // Keep Practice's existing behavior for pending textual results.
    if (activity !== 'practice') {
      session.cancel();
      session.clearOutcome();
    }
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') hidePage();
  }

  onMount(() => {
    window.addEventListener('storage', layouts.listen);
    window.addEventListener('pagehide', hidePage);
    void session.init();
    document.addEventListener('visibilitychange', onVisibility);
    timer = setInterval(() => {
      seconds = shadow.active() ? shadow.seconds() : session.recordedSeconds();
      level = session.inputLevel();
      if (state.phase !== 'recording') {
        quietTicks = 0;
        soundArrived = false;
      } else if (level < QUIET_LEVEL) {
        quietTicks += 1;
      } else {
        quietTicks = 0;
        soundArrived = true;
      }
    }, LEVEL_EVERY_MS);
  });

  onDestroy(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('storage', layouts.listen);
    window.removeEventListener('pagehide', hidePage);
    clearInterval(timer);
    revisionRequest++;
    guideRequest++;
    unsubscribe();
    forgetReference();
    shadow.dispose();
    reference.dispose();
    // Leaving the screen releases the microphone and the model's memory.
    session.dispose();
  });
</script>

<div class="page-stack" data-experimental-feature="pronunciation-prototype" data-phase={state.phase}>
  <div class="activity-tools">
    <div class="segmented activities" role="group" aria-label="Pronunciation activity">
      <button type="button" aria-pressed={activity === 'practice'} on:click={() => switchActivity('practice')} data-activity="practice">Practice</button>
      <button type="button" aria-pressed={training} on:click={() => switchActivity('phonetic')} data-activity="phonetic">Phonetic Training</button>
      <button type="button" aria-pressed={activity === 'rhythm'} on:click={() => switchActivity('rhythm')} data-activity="rhythm">Rhythm Training</button>
      <button type="button" aria-pressed={activity === 'stress'} on:click={() => switchActivity('stress')} data-activity="stress">Stress Training</button>
      <button type="button" aria-pressed={activity === 'connected-speech'} on:click={() => switchActivity('connected-speech')} data-activity="connected-speech">Connected Speech</button>
    </div>

    <label class="layout-action">Layout for {layoutNames[scope]}
      <select on:change={event => applyLayout(event.currentTarget)} data-layout-actions>
        <option value="">Layout actions…</option>
        <option value="expand">Expand all optional panels</option>
        <option value="collapse">Collapse all optional panels</option>
        <option value="reset">Reset layout to defaults</option>
      </select>
    </label>
  </div>

  {#if training}
    <PhoneticTraining {reference} {referenceState} {busy} onChange={phoneticChange} bind:nextExercise={nextPhonetic} />
  {:else if activity === 'connected-speech'}
    <ConnectedSpeech bind:this={connectedPanel} lesson={connectedLesson} mode={connectedMode}
      phrase={connectedPhrase} translation={guideItem?.translation ?? ''} checking={checkingGuide}
      restriction={guideItem?.variants[0].referenceUnavailable} {reference} {referenceState} {busy}
      onSelect={selectConnected} onRecordingControls={openRecordingControls} />
  {:else if activity === 'stress'}
    <StressTraining bind:this={stressPanel} lesson={stressLesson} situation={stressSituation} mode={stressMode}
      sentence={stressSentence} translation={guideItem?.translation ?? ''} checking={checkingGuide}
      restriction={guideItem?.variants[0].referenceUnavailable} {reference} {referenceState} {busy}
      onSelect={selectStress} onRecordingControls={openRecordingControls} />
  {:else if activity === 'rhythm'}
    <section class="panel" aria-labelledby="rhythm-title" data-rhythm>
      <h2 class="panel__title" id="rhythm-title">Rhythm Training</h2>
      <label class="group-choice">Lesson
        <select bind:this={lessonSelector} value={rhythmId} on:change={(e) => selectLesson(e.currentTarget.value)} data-control="rhythm-lesson">
          {#each RHYTHM_LESSONS as lesson}<option value={lesson.id}>{lesson.title}</option>{/each}
        </select>
      </label>
      {#if rhythmItem && parts.length}
        {#key rhythmId}
          <RhythmTraining lesson={definition} item={rhythmItem} {parts} {reference} {referenceState} {busy}
            bind:stage={rhythmStage} bind:hidden={guidanceHidden} onRestart={resetExercise} onRecordingControls={openRecordingControls} />
        {/key}
      {:else}
        <p role="status">{checkingLesson ? 'Checking the lesson reference…' : 'This lesson is unavailable for the current catalog revision. Choose another lesson.'}</p>
      {/if}
    </section>
  {/if}

  {#if connectedSpeak || stressSpeak || (activity === 'practice' && item && group) || (training && phoneticMode === 'speak') || (activity === 'rhythm' && parts.length && rhythmStage === 'whole')}
    <section class="panel" aria-labelledby="say-this" bind:this={recordingSection}>
      {#if stressSpeak || connectedSpeak}
        <h2 id="say-this" class="panel__title" tabindex="-1">{connectedSpeak ? 'Record the complete phrase' : 'Record the complete sentence'}</h2>
      {:else}
        <h2 id="say-this" class="panel__title">{activity === 'rhythm' ? 'Record the complete phrase' : 'Say this'}</h2>
      {/if}

      {#if activity === 'practice' && item && group}
      <label class="group-choice">
        <span>Topic</span>
        <select value={group.id} on:change={(event) => choose(event.currentTarget.value, 0)} disabled={busy} data-control="group">
          {#each groups as option (option.id)}<option value={option.id}>{option.title} ({option.items.length})</option>{/each}
        </select>
      </label>

      <article class="prompt-card" aria-labelledby="reference-title" data-reference data-target-kind={variant.target.kind} data-target-entry={variant.target.entryId}>
        <p class="muted">{KIND_LABELS[item.target.kind]} {Math.min(position, group.items.length - 1) + 1} of {group.items.length}</p>
        {#if item.variants.length > 1}
          <div class="segmented" role="group" aria-label="What to say" data-control="variant">
            {#each item.variants as option, index (index)}
              <button type="button" aria-pressed={option === variant} disabled={busy} on:click={() => chooseVariant(index)} data-variant={index} data-variant-kind={option.target.kind}>{index === 0 ? option.label : `${option.label}: ${option.target.text}`}</button>
            {/each}
          </div>
        {/if}
        <h3 id="reference-title" class="card-label">Reference: the {saying} to say</h3>
        <p class="prompt-card__text" lang="en" translate="no" data-target-text>{variant.target.text}</p>
        {#if variant.transcription}
          <p class="ipa prompt-card__ipa" translate="no" data-target-transcription>{variant.transcription}</p>
        {:else}
          <p class="muted" data-no-transcription>The learning material has no transcription for this {saying}.</p>
        {/if}
        {#if item.translation}<p class="muted" lang="uk" data-target-translation>{item.translation}</p>{/if}
        {#if item.source}
          <p class="muted" data-target-source>From: <span lang="en" translate="no">{item.source}</span>{#if item.sourceTranscription}{' '}<span class="ipa" translate="no" data-source-transcription>{item.sourceTranscription}</span>{/if}{#if item.sourceTranslation}{' · '}<span lang="uk" data-source-translation>{item.sourceTranslation}</span>{/if}</p>
        {/if}
        <div class="row-actions">
          {#if referenceState.availability === 'ready'}
            <Button size="sm" icon="listen" onClick={listen} disabled={busy || Boolean(variant.referenceUnavailable)} aria-describedby={variant.referenceUnavailable ? 'reference-unavailable' : undefined} data-action="listen">{referenceState.speaking ? 'Listen again' : 'Listen'}</Button>
          {/if}
          {#if referenceState.speaking && !$shadow.busy}
            <Button size="sm" icon="stop" onClick={() => reference.stop()} data-action="stop-reference">Stop listening</Button>
          {/if}
          <Button size="sm" onClick={() => step(-1)} disabled={echoBusy} data-action="previous">Previous</Button>
          <Button size="sm" onClick={() => step(1)} disabled={echoBusy} data-action="next">Next</Button>
        </div>
        <ReferenceControls {referenceState} {busy} />
        {#if variant.referenceUnavailable}
          <p class="muted" id="reference-unavailable" data-reference-unavailable>{variant.referenceUnavailable}</p>
        {/if}
        <p class="muted" data-reference-voice={referenceState.availability}>
          {#if referenceState.availability === 'ready' && variant.referenceUnavailable}
            The local synthetic voice (<span translate="no">{referenceState.voice}</span>) is available for other references.
          {:else if referenceState.availability === 'ready'}
            Listen reads the {saying} aloud with a voice of this device (<span translate="no">{referenceState.voice}</span>). It is a synthetic voice, not a recording of a speaker.
          {:else if referenceState.availability === 'no-voice'}
            There is nothing to listen to here: this browser offers no English voice that runs on this device. A voice that would send the text to a server is not used.
          {:else if referenceState.availability === 'unavailable-voice'}
            The saved voice <span translate="no">{savedVoice?.name} ({savedVoice?.lang})</span> is unavailable as a local English voice. Connect or enable it, or choose another local voice above. Playback will not use a different voice in its place.
          {:else}
            There is nothing to listen to here: this browser cannot read text aloud.
          {/if}
        </p>
      </article>
      {:else if training}
        <article class="prompt-card" data-phonetic-reference>
          <h3 class="card-label">Reference: the word to say</h3>
          <p class="prompt-card__text" lang="en" translate="no" data-target-text>{phoneticWord.text}</p>
          <p class="ipa" translate="no">{phoneticWord.ipa}</p>
          <p lang="uk">{phoneticWord.translation}</p>
        </article>
      {/if}

      {#if phrasePractice}
        <div class="practice-method">
          <div class="segmented" role="group" aria-label="Practice method" data-practice-method>
            <button type="button" aria-pressed={!shadowing} data-method="echo" on:click={() => chooseMethod(false)}>Echo</button>
            <button type="button" aria-pressed={shadowing} data-method="shadowing" disabled={methodLocked} on:click={() => chooseMethod(true)}>Shadowing</button>
          </div>
          {#if shadowing}
            <p id="shadow-guide"><strong>Use headphones.</strong> Speak along with the reference. Your microphone may pick up the reference, so recognition is off. Choose Echo for feedback.</p>
          {:else}
            <p class="muted">Listen first, then repeat. Choose Shadowing to speak along without a speech model.</p>
          {/if}
        </div>
      {/if}

      {#if modelLoaded || shadowing}
      <div class="microphone" data-microphone>
        {#if named.length > 0 || chosenMissing}
          <label class="group-choice">
            <span>Microphone</span>
            <select bind:this={microphoneSelect} value={state.chosenMicrophone ?? ''} on:change={(event) => session.chooseMicrophone(event.currentTarget.value || null)} disabled={busy} data-control="microphone">
              <option value="">The browser's choice</option>
              {#each state.microphones as device, index (device.deviceId)}<option value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>{/each}
              {#if chosenMissing}<option value={state.chosenMicrophone}>The microphone that you chose (not connected)</option>{/if}
            </select>
          </label>
          {#if chosenMissing}
            <p data-microphone-missing>The microphone that you chose is not connected. A recording will not use another one in its place. Connect it, or choose another microphone.</p>
          {/if}
        {:else}
          <p class="muted" data-microphone-hint>The browser chooses the microphone. After the first recording you can choose one here.</p>
        {/if}
        {#if state.activeMicrophone && !shadowing}
          <p data-active-microphone>{recording ? 'Recording from' : 'The last recording came from'}: <strong translate="no">{state.activeMicrophone.label || 'a microphone that the browser does not name'}</strong></p>
        {/if}
      </div>

      <p class="privacy-note" id="recording-privacy" data-recording-privacy>Your latest recording is kept temporarily in this page so you can listen to it. It is not saved or uploaded.</p>
      {#if shadowing}
        {#if restriction || referenceState.availability !== 'ready' || !referenceState.voice?.trim()}
          <p role="status" data-shadow-voice>{restriction || 'Choose an available local English voice to start Shadowing.'}</p>
        {/if}
        <ShadowingControls {shadow} start={startShadowing} {seconds} preview={referenceState.speaking}
          hasRecording={$listening.seconds !== null}
          ready={!methodLocked && !chosenMissing && !restriction && referenceState.availability === 'ready' && Boolean(referenceState.voice?.trim())} />
      {:else}
      <div class="record-actions" bind:this={echoActions}>
        {#if state.phase === 'ready'}
          <Button variant="primary" size="lg" onClick={record} data-action="record">{state.outcome ? 'Record again' : 'Record'}</Button>
          <span class="muted">Recording stops by itself after {MAX_SECONDS} seconds.</span>
        {:else}
          {#if state.phase === 'recording'}
            <Button variant="primary" size="lg" icon="stop" onClick={() => { if (stressSpeak || connectedSpeak) recordingSection?.querySelector<HTMLElement>('#say-this')?.focus(); void session.stop(); }} data-action="stop">Stop</Button>
          {/if}
          <!-- Keep keyboard focus on Cancel as a pending grant becomes a recording. -->
          <Button onClick={() => session.cancel()} data-action="cancel">Cancel</Button>
        {/if}
      </div>

      <div aria-live="polite" data-record-status>
        {#if waitingForSilence}
          <p data-echo-wait>Microphone off. The reference is still stopping. Wait a moment, then press Record again.</p>
        {:else if state.phase === 'starting'}
          <p>Waiting for the microphone. The browser may ask for permission.</p>
        {:else if state.phase === 'recording'}
          <p><span class="recording-dot" aria-hidden="true"></span>Recording: {seconds.toFixed(1)} s. Say the {saying}, then choose Stop.</p>
        {:else if state.phase === 'recognizing'}
          <p>Recognizing on this device…</p>
        {/if}
      </div>

      {#if recording}
        <!-- Outside the announced region above: the bar moves all the time. Only the sentence about it is announced, when it changes. -->
        <div class="level" data-input-level={level.toFixed(3)} data-input-state={inputState}>
          <label for="input-level">Input level</label>
          <meter id="input-level" min="0" max="1" value={levelShown}></meter>
          <span role="status" data-input-text>
            {#if inputState === 'quiet'}No sound is arriving from the microphone. Check that it is the right one and that it is not muted.{:else if inputState === 'sound'}Sound is arriving.{:else}Listening for sound.{/if}
          </span>
          <p class="muted">The level shows that the microphone hears something. It says nothing about how you speak.</p>
        </div>
      {/if}

      {/if}
      {:else}
        <p class="muted" data-record-unavailable>Recording is unavailable until the speech model is ready. You can read and listen now.</p>
      {/if}

      <SelfListening {listening} {busy} text={selectedReference} intonation={phrasePractice && !shadowing}
        canRead={Boolean(selectedReference && !restriction && referenceState.availability === 'ready')}
        canRecord={shadowing ? !methodLocked && !chosenMissing && !restriction && referenceState.availability === 'ready' : state.phase === 'ready' && state.working !== 'removal'}
        recordAgain={event => { if (shadowing) startShadowing(event); else record(); void tick().then(openRecordingControls); }}>
        <Intonation {listening} {groups} {choose} {busy} current={activity === 'practice' ? item : undefined} />
      </SelfListening>

      {#if shadowing}
        {#if $listening.error && !expanded($layouts[scope], 'self-listening')}<p role="alert">{$listening.error}</p>{/if}
        {#if $listening.seconds !== null}
          <div class="row-actions" data-result-actions>
            <Button iconEnd="arrow-right" onClick={nextResult} data-action="next-after-result">{activity === 'practice' ? 'Next' : 'Next lesson'}</Button>
          </div>
        {/if}
      {:else}
      <div aria-live="polite" data-outcome={state.outcome?.kind ?? 'none'}>
        {#if state.outcome?.kind === 'heard'}
          <Disclosure panel="transcript" label="Transcript and word comparison" summary="Recognized words available">
            <div class="heard" data-recognized>
              <p class="heard__label">The recognizer heard:</p>
              <p class="heard__text" lang="en" translate="no" data-heard-text>{state.outcome.text}</p>
              <p class="muted" data-timing>{oneDecimal(state.outcome.recordedSeconds)} s recorded, {oneDecimal(state.outcome.processedSeconds)} s of it given to the recognizer, recognized in {oneDecimal(state.outcome.elapsedMs / 1000)} s.</p>
              <p class="muted">A recognizer can mishear correct speech, and it can also turn a mispronounced word into the expected one. A difference is not a mistake, and a match is not a proof.</p>
            </div>
            {#if !busy && (activity !== 'rhythm' || !guidanceHidden)}
              <RecognitionComparison reference={selectedReference} recognized={state.outcome.text} />
            {/if}
          </Disclosure>
        {:else if state.outcome?.kind === 'empty'}
          <div class="heard" data-recognized>
            <p class="heard__label">The recognizer gave no words:</p>
            <p class="heard__text heard__text--empty" data-heard-text>(no words)</p>
              <p data-empty-meaning>The recognition ran to its end and returned nothing. That is a limit of the recognizer. It is not a result about your pronunciation, and it says nothing about how you said the {saying}. Record again.</p>
            <p class="muted" data-timing>{oneDecimal(state.outcome.recordedSeconds)} s recorded, {oneDecimal(state.outcome.processedSeconds)} s of it given to the recognizer, recognized in {oneDecimal(state.outcome.elapsedMs / 1000)} s.</p>
          </div>
        {:else if state.outcome?.kind === 'no-activity'}
          <Notice tone="warning" title="No speech was found in the recording" role="none">
            <p data-unable-reason>{state.outcome.message}</p>
            <p class="muted" data-timing>{oneDecimal(state.outcome.recordedSeconds)} s recorded. The recognizer was not asked.</p>
          </Notice>
        {:else if state.outcome?.kind === 'unable'}
          <Notice tone="warning" title="No result for this recording" role="none"><p data-unable-reason>{state.outcome.message}</p></Notice>
        {:else if state.outcome?.kind === 'failed'}
          <Notice tone="error" title="The recognition did not work" role="none">
            <p data-unable-reason>{state.outcome.message}</p>
            <p class="muted">This is a technical problem. It is not a result about your speech.</p>
          </Notice>
        {/if}
      </div>

      {#if timingScope && state.outcome}
        <Disclosure panel="timing" label="Speech Timing" summary={state.outcome.speechTiming?.energy ? 'Signal measurements available' : 'Limited measurements'}>
          <SpeechTiming result={state.outcome} />
        </Disclosure>
      {/if}
      {#if state.outcome && state.phase === 'ready'}
        <!-- Outside the announced region: the result is announced, its two ways on are not read out with it. -->
        <div class="row-actions" data-result-actions>
          {#if !$listening.seconds || !expanded($layouts[scope], 'self-listening')}
            <Button variant="primary" onClick={record} data-action="record-again">Record this {saying} again</Button>
          {/if}
          <Button iconEnd="arrow-right" onClick={nextResult} data-action="next-after-result">{activity === 'rhythm' || stressSpeak || connectedSpeak ? 'Next lesson' : 'Next'}</Button>
        </div>
      {/if}
      {/if}
    </section>
  {:else if activity === 'practice'}
    <section class="panel"><p>There is no phrase to record in the current learning material.</p></section>
  {/if}

  {#if !shadowing}<p class="privacy-note">Speech stays on this device. Recognition shows the words the model heard. It does not measure pronunciation.</p>{/if}
  <section class="panel" aria-labelledby="speech-model">
    <h2 id="speech-model" class="panel__title" tabindex="-1">Speech model</h2>
    <div aria-live="polite" data-model-state>
      {#if shadowing}
        <p>Shadowing uses only the local reference and your recording. Switch to Echo to use the speech model.</p>
      {:else if state.phase === 'checking'}
        <p>Checking the speech model…</p>
      {:else if state.phase === 'unsupported'}
        <p>Recording is not available here. {state.notice}</p>
      {:else if state.phase === 'installing'}
        <p>Downloading and checking the speech model…</p>
        <progress max={state.progress?.total ?? 1} value={state.progress?.loaded ?? 0} aria-label="Download of the speech model"></progress>
        <p class="muted">{megabytes(state.progress?.loaded ?? 0)} of {megabytes(state.progress?.total ?? TOTAL_BYTES)} MB</p>
      {:else if state.phase === 'loading'}
        <p>Loading the speech model…</p>
      {:else if state.phase === 'no-model' && state.installed && filesDamaged}
        <p>The files of the speech model in this browser are damaged. They are not used. Remove them, then download the model again.</p>
      {:else if state.phase === 'no-model' && state.installed}
        <p>The speech model is in this browser. Load it to record.</p>
      {:else if state.phase === 'no-model' && installation?.state === 'incomplete'}
        <p>This browser holds {installation.files} {installation.files === 1 ? 'file' : 'files'} ({megabytes(installation.bytes)} MB) of a download that did not finish. They are not used.{state.downloadOffered ? ' A new download replaces them.' : ''}</p>
      {:else if state.phase === 'no-model' && installation?.state === 'damaged'}
        <p>The speech model in this browser is damaged, so it is not used.{state.downloadOffered ? ' A new download replaces it.' : ''}</p>
      {:else if state.phase === 'no-model' && state.downloadOffered}
        <p>Recording needs a speech model of {megabytes(state.downloadBytes)} MB ({state.downloadBytes.toLocaleString('en-US')} bytes). It is downloaded once from this site, checked file by file and kept in this browser.</p>
      {:else if state.phase === 'no-model'}
        <p>This page does not offer a model download, so recording is not available here.</p>
      {:else}
        <p>The speech model is loaded.</p>
      {/if}
    </div>

    {#if !shadowing}
    {#if state.notice && state.phase === 'no-model'}
      <Notice tone="error" title="The speech model is not loaded"><p>{state.notice}</p></Notice>
    {/if}

    {#if state.fileProblems && settled}
      {#if filesDamaged}
        <Notice tone="error" title="The installed files are not the expected ones" role="none">
          <ul data-file-problems>
            {#each state.fileProblems as problem}<li>{problem}</li>{/each}
          </ul>
          {#if state.phase === 'ready'}
            <p data-files-loaded-note>The model that is loaded now was checked when it was read. It cannot be loaded again from these files: remove them, then download the model again.</p>
          {/if}
        </Notice>
      {:else}
        <p role="status" data-files-checked>Checked now: every installed file is the expected one, by its size and its SHA-256.</p>
      {/if}
    {/if}

    {#if canOffer && capacity && capacity.state !== 'sufficient'}
      <Notice tone="warning" title="The model cannot be downloaded now" role="none">
        {#if capacity.state === 'insufficient'}
          <p data-capacity-reason>The browser estimates {size(capacity.free)} of free storage for this site. A download asks for {size(capacity.need.total)}, so {size(capacity.shortBy)} are missing.</p>
        {:else}
          <p data-capacity-reason>{capacity.reason} Without an estimate the model is not downloaded.</p>
        {/if}
        <p>Your learning data is not changed. Do not clear the data of this site to make room: that would remove your learning data too.</p>
      </Notice>
    {:else if canOffer && !storage}
      <Notice tone="warning" title="The model cannot be downloaded now" role="none">
        <p data-capacity-reason>The browser's storage could not be asked, so there is no estimate to decide on.</p>
      </Notice>
    {/if}

    {#if settled && storage && !storage.canCoordinate}
      <Notice tone="warning" title="The speech model cannot be downloaded or removed in this browser" role="none">
        <p data-no-coordination>This browser has no way to make sure that only one tab changes the speech model at a time. Without that, one tab could remove files that another tab has just stored. So nothing is downloaded and nothing is removed here.{state.installed ? ' The model that is in this browser can still be loaded.' : ''}</p>
      </Notice>
    {/if}

    <div class="model-actions">
      {#if state.phase === 'no-model' && state.installed && !filesDamaged}
        <Button variant="primary" onClick={() => void session.prepare()} data-action="load-model">Load the speech model</Button>
      {:else if canOffer && coordinated && capacity?.state === 'sufficient'}
        <Button variant="primary" icon="download" onClick={() => void askToInstall()} data-action="install-model">Download and install ({megabytes(state.downloadBytes)} MB)</Button>
      {:else if canOffer && coordinated}
        <Button onClick={() => void session.refreshStorage()} data-action="check-storage">Check the storage again</Button>
      {:else if state.phase === 'installing' || state.phase === 'loading'}
        <Button onClick={() => session.cancelPrepare()} data-action="cancel-install">Cancel</Button>
      {/if}
    </div>
    {/if}
    {#if settled && coordinated && leftovers && (!state.installed || filesDamaged)}
      <Button variant="quiet" icon="trash" disabled={state.working !== null} onClick={() => void session.removeModel()} data-action="remove-model-files">Remove these files</Button>
    {/if}
    <Disclosure panel="model" label="Model, storage and licences"
      summary={shadowing ? 'Not needed for Shadowing' : modelLoaded ? 'Loaded' : state.phase === 'no-model' ? (filesDamaged ? 'Repair required' : state.installed ? 'Load required' : 'Installation required') : ''}>
      <div class="model-actions">
        {#if settled && coordinated && state.installed && !filesDamaged}
          <Button variant="quiet" icon="trash" disabled={state.working !== null} onClick={() => void session.removeModel()} data-action="delete-model">Delete downloaded model</Button>
        {/if}
      </div>
      {#if settled && coordinated && (state.installed || leftovers)}
        <p class="muted">Removing deletes the files of the speech model and nothing else. Learning data, settings and the other versions stay as they are.</p>
      {/if}

      <dl class="facts">
        <dt>Model</dt>
        <dd data-model-fact="model">{MODEL.name} ({MODEL.repository}, revision {MODEL.revision.slice(0, 12)}, {MODEL.licence})</dd>
        <dt>Runtime</dt>
        <dd data-model-fact="runtime">{RUNTIME.package} {RUNTIME.version}, WebAssembly, one thread ({RUNTIME.licence})</dd>
        <dt>Licences</dt>
        <dd data-model-fact="licences">
          {#each LICENCE_NOTICES as notice, index (notice.id)}{index > 0 ? ' · ' : ''}<a href={notice.href} target="_blank" rel="noopener" data-licence={notice.id}>{notice.label}</a>{/each}
          <p><a href={CONTENT_LICENCES_URL} data-content-licences>Learning content sources and licences: CMUdict and Wiktionary</a></p>
        </dd>
      </dl>

      {#if settled && (storage || installation)}
        <section aria-labelledby="model-storage" data-storage-panel data-capacity={capacity?.state ?? 'unread'} data-persistence={storage?.persistence ?? 'unread'} data-installation={installation?.state ?? 'unread'}>
          <h3 id="model-storage">Storage in this browser</h3>
          <p>Every version of the trainer keeps its data in the storage that this browser gives to this site: the learning data of this version, of the stable version and of the previous version (v1), and the speech model. The browser limits that storage as a whole. When a browser removes a site's data, it removes all of it.</p>
          <dl class="facts" aria-live="polite">
            {#if capacity && capacity.state !== 'unknown'}
              <dt>Used by this site</dt>
              <dd data-storage-fact="usage">{size(capacity.usage)} of {size(capacity.quota)}, by the browser's estimate, all versions together</dd>
              <dt>Free</dt>
              <dd data-storage-fact="free">{size(capacity.free)}</dd>
            {:else}
              <dt>Used by this site</dt>
              <dd data-storage-fact="usage">Not known. {capacity ? capacity.reason : 'The browser could not be asked.'}</dd>
            {/if}
            {#if capacity}
              <dt>A download asks for</dt>
              <dd data-storage-fact="need">{size(capacity.need.total)} of free storage, by the browser's estimate: {size(capacity.need.files)} for the files, {size(capacity.need.verifying)} while a file is being stored, and {size(capacity.need.reserve)} of headroom for learning data</dd>
            {/if}
            <dt>Speech model here</dt>
            <dd data-storage-fact="installation">
              {#if !installation}
                Not known: the model's files could not be looked at.
              {:else if installation.state === 'installed'}
                Installed, {megabytes(installation.bytes)} MB. Complete by the list of files and their sizes.
              {:else if installation.state === 'incomplete'}
                {installation.files} {installation.files === 1 ? 'file' : 'files'} of a download that did not finish, {megabytes(installation.bytes)} MB. Never used.
              {:else if installation.state === 'damaged'}
                Damaged, {megabytes(installation.bytes)} MB: {installation.problems.join('; ')}. Never used.
              {:else}
                Not in this browser.
              {/if}
              {#if installation && installation.otherBytes > 0}
                <span data-storage-fact="other-version">Also {megabytes(installation.otherBytes)} MB of another version of the model, which this build does not use.</span>
              {/if}
              {#if state.phase === 'ready' && installation && installation.state !== 'installed'}
                <span data-storage-fact="in-memory">The model that is loaded now stays in memory until you leave this screen. It cannot be loaded again without a new download.</span>
              {/if}
            </dd>
            <dt>Kept by the browser</dt>
            <dd data-storage-fact="persistence">
              {#if storage?.persistence === 'persistent'}
                The browser says that it will not remove this site's data by itself.
              {:else if storage?.persistence === 'best-effort'}
                The browser may remove this site's data by itself, for example when the device runs low on storage.
              {:else}
                This browser does not say whether it may remove this site's data by itself. Assume that it may.
              {/if}
            </dd>
          </dl>

          {#if capacity}
            <p data-estimate-limits>These numbers are the browser's estimate. They are approximate, and the trainer cannot reserve storage. A download that succeeds does not mean that {size(capacity.need.reserve)} are left afterwards. A later save of learning data, or a recovery from a backup, can still be refused for lack of room.</p>
          {/if}

          {#if storage?.answer === 'granted'}
            <p role="status" data-persistence-answer="granted">The browser agreed to keep this site's data. That is not a backup.</p>
          {:else if storage?.answer === 'declined'}
            <p role="status" data-persistence-answer="declined">The browser did not agree. Some browsers decide this by themselves, without asking you. Nothing changed.</p>
          {:else if storage?.answer === 'unsupported'}
            <p role="status" data-persistence-answer="unsupported">This browser cannot be asked to keep this site's data.</p>
          {:else if storage?.answer === 'failed'}
            <p role="status" data-persistence-answer="failed">The browser could not be asked. Nothing changed.</p>
          {/if}

          <p data-not-a-backup>None of this is a backup. Whatever the browser says, the data of this site is lost when the site's data is cleared, with the browser profile, and with the device. Only a backup file that is kept outside this browser protects your learning data. <a href="#backup" data-action="open-backup">Open the Backup screen</a></p>

          <div class="model-actions">
            <Button size="sm" onClick={() => void session.refreshStorage()} data-action="refresh-storage">Read again</Button>
            {#if installation?.state === 'installed' && !filesDamaged}
              <Button size="sm" disabled={state.working !== null} busy={state.working === 'files'} onClick={() => void session.checkFiles()} data-action="check-files">{state.working === 'files' ? 'Checking the files…' : 'Check the installed files'}</Button>
            {/if}
            {#if storage?.canAskForPersistence && storage.persistence !== 'persistent'}
              <Button size="sm" disabled={state.askingPersistence} onClick={askForPersistence} data-action="ask-persistence">{state.askingPersistence ? 'Waiting for the browser’s answer…' : 'Ask the browser to keep this site’s data'}</Button>
            {/if}
          </div>
          {#if state.askingPersistence}
            <p class="muted" role="status">The browser may be asking you now. Everything else on this screen keeps working.</p>
          {/if}
        </section>
      {/if}
    </Disclosure>
  </section>

  <Disclosure panel="preview" label="First-use guide and technical information" summary="Backup, browser support and preview notes">
    <Notice tone="info" title="Experimental v3: a test preview" role="none">
      <p data-preview-notice>This is an experimental version for testing. It can change, stop working or be taken down at any time. Its address is public: anyone who has it can open this page.</p>
      <p>{shadowing ? 'Shadowing is for listening only.' : 'Your speech is recognized on this device.'} Only the latest recording is held in this page for replay. It is not saved or uploaded.</p>
      <p data-result-limits>The result shows what the recognizer heard. It can be empty or wrong, also when you spoke clearly. It is not a score of your pronunciation.</p>
    </Notice>

    <section aria-labelledby="first-use" data-first-use>
      <h2 id="first-use" class="panel__title">Before you start</h2>
      <ul class="guide">
        <li data-guide="profile"><strong>Browser profile.</strong> For the first tests, use a separate browser profile. This version shares the browser's storage for this site with the stable version and with the previous version (v1). If the profile holds learning data that you value, save a backup file first and keep it outside the browser. <a href="#backup" data-guide-link="backup">Open the Backup screen</a></li>
        <li data-guide="model"><strong>Speech model for Echo.</strong> Recording needs one download of {megabytes(TOTAL_BYTES)} MB from this site. It starts only after you confirm it, every file is checked, and you can delete the model on this screen at any time. Shadowing works without it.</li>
        <li data-guide="microphone"><strong>Microphone.</strong> The browser asks for permission at the first recording. After that, this screen names the microphone that is recorded and lets you choose another one. While you record, the input level shows whether sound arrives.</li>
        <li data-guide="browsers"><strong>Tested browsers.</strong> {TESTED_BROWSERS}. Safari and phones have not been tested.</li>
        <li data-guide="limits"><strong>Known limits.</strong> The recognizer sometimes gives no words, or other words than you said. A breath, a movement or changing background noise before you speak makes an empty result more likely. A single short word is recognized less often than a phrase: the result may be empty, or a word that sounds similar. Record again: it is not a result about you.</li>
        <li data-guide="report"><strong>Report a problem.</strong> <a href={REPORT_ADDRESS} target="_blank" rel="noopener noreferrer" data-guide-link="report">Open an issue on GitHub</a> (the link leaves this site). Name the browser and its version, the device and the microphone, the phrase, and what this screen showed. Leave out personal data.</li>
      </ul>
    </section>

    <section aria-labelledby="experimental-build">
      <h2 id="experimental-build" class="card-label">About this build</h2>
      <p>This is the experimental version of the trainer, published as a test preview. It keeps its learning data in its own browser database. It reads the data of the other versions only on the Backup screen, and it writes that data only when you recover it there from a backup file and confirm.</p>
      <dl class="facts">
        <dt>Product</dt>
        <dd data-build-fact="product">{__ENG_PRODUCT__}</dd>
        <dt>Browser database</dt>
        <dd data-build-fact="database">{__ENG_DATABASE__}</dd>
      </dl>
    </section>

    <section aria-labelledby="experimental-versions">
      <h2 id="experimental-versions" class="card-label">Other versions</h2>
      <p>Each version keeps its own, separate progress.</p>
      {#each __ENG_VERSION_LINKS__ as version (version.product)}
        <p><a class="link-button" href={version.href} data-version-link={version.product}><Icon name="external" size={18} />{VERSION_LABELS[version.product]}</a></p>
      {/each}
    </section>
  </Disclosure>
</div>

<dialog bind:this={installDialog} class="dialog" aria-labelledby="install-confirm-title" aria-describedby="install-confirm-body" data-install-confirm={asking ? 'open' : 'closed'} on:cancel|preventDefault={closeInstall}>
  <h2 id="install-confirm-title" class="dialog__title">Download the speech model?</h2>
  <div id="install-confirm-body" class="dialog__body">
    {#if asking && capacity && capacity.state === 'sufficient'}
      <p>This stores {megabytes(state.downloadBytes)} MB in this browser, in the same storage as your learning data. The browser estimates {size(capacity.free)} of free storage for this site, and this site uses {size(capacity.usage)} now.</p>
      <ul>
        <li>A browser that runs short of storage can remove everything that this site keeps, in one step: the learning data of every version together with the model.</li>
        <li>The model makes this site use much more storage than before. The trainer cannot stop a browser from removing a site's data, and it cannot reserve storage. The numbers are estimates: the browser can still refuse to store a file, and after the download less room can be left than the estimate says. A later save of learning data, or a recovery from a backup, can then be refused.</li>
        <li>Only a backup file that is kept outside this browser protects your learning data. The trainer cannot see whether you have one.</li>
      </ul>
      <p><a href="#backup" on:click={closeInstall} data-action="open-backup-first">Save a backup file first</a> on the Backup screen. That closes this question, and nothing is downloaded.</p>
      <label class="acknowledge">
        <input type="checkbox" bind:checked={acknowledged} data-control="backup-acknowledged" />
        <span>I have saved a backup file of the learning data in this browser, or this browser profile holds nothing that I want to keep.</span>
      </label>
    {:else if asking}
      <p data-install-changed>The browser's estimate changed while this question was open: there is no room for the model now. Nothing was downloaded.</p>
    {/if}
  </div>
  {#if asking}
    <div class="dialog__actions">
      <button bind:this={installCancel} type="button" class="btn btn--secondary btn--md" on:click={closeInstall} data-action="cancel-install-confirm">Cancel</button>
      <button type="button" class="btn btn--primary btn--md" disabled={!acknowledged || capacity?.state !== 'sufficient'} on:click={confirmInstall} data-action="confirm-install">Download and install</button>
    </div>
  {/if}
</dialog>

<style>
  .activity-tools { display: flex; flex-wrap: wrap; align-items: end; gap: var(--space-2) var(--space-4); }
  .activities { flex-wrap: wrap; }
  .practice-method { display: grid; justify-items: start; gap: var(--space-2); }
  .practice-method p { margin: 0; max-width: 64ch; }
  .practice-method .segmented { max-width: 100%; flex-wrap: wrap; }
  .layout-action { display: grid; gap: .15rem; font-size: .875rem; }
  .layout-action select { min-height: 44px; font: inherit; max-width: 100%; }
  .privacy-note { margin: 0; color: var(--color-text-secondary); }
  @media (max-width: 36rem) {
    .activities { display: grid; grid-template-columns: 1fr 1fr; width: 100%; }
    .activities button { white-space: normal; }
    .activities button:last-child { grid-column: 1 / -1; }
    .layout-action { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
  }
  .model-actions,
  .record-actions,
  .row-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .model-actions:empty {
    display: none;
  }
  .facts {
    display: grid;
    grid-template-columns: minmax(5rem, max-content) minmax(0, 1fr);
    gap: var(--space-1) var(--space-3);
    margin: 0;
    color: var(--color-text-secondary);
  }
  .facts dd {
    margin: 0;
  }
  .guide {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding-left: 1.25rem;
  }
  .acknowledge {
    display: grid;
    grid-template-columns: minmax(5rem, max-content) minmax(0, 1fr);
    gap: var(--space-2);
    align-items: start;
    color: var(--color-text);
  }
  .acknowledge input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0.15rem 0 0;
  }
  .group-choice {
    display: grid;
    gap: var(--space-1);
    max-width: 28rem;
  }
  .group-choice select {
    min-height: 44px;
    font: inherit;
  }
  progress {
    width: 100%;
    max-width: 28rem;
  }
  .heard {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--color-divider);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }
  .heard__label,
  .card-label {
    margin: 0;
    font: inherit;
    font-weight: 600;
  }
  /* The reference and the recognizer's text are two cards that do not look alike: the reference is
     the learning material, the other one is a machine's reading of a recording. */
  .heard {
    border-style: dashed;
  }
  .prompt-card__ipa {
    margin: 0;
    font-size: 1.125rem;
    color: var(--color-text-secondary);
    overflow-wrap: anywhere;
  }
  .prompt-card p {
    margin: 0;
  }
  .heard__text {
    margin: 0;
    font-size: 1.25rem;
  }
  .heard__text--empty {
    color: var(--color-text-muted);
  }
  .microphone {
    display: grid;
    gap: var(--space-2);
  }
  .microphone p {
    margin: 0;
  }
  .level {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .level p {
    margin: 0;
    flex-basis: 100%;
  }
  .level meter {
    width: 12rem;
    max-width: 100%;
    height: 1rem;
  }
  .recording-dot {
    display: inline-block;
    width: 0.65em;
    height: 0.65em;
    margin-right: 0.5em;
    border-radius: 50%;
    background: currentColor;
  }
</style>
