import type { PayloadAction } from "@reduxjs/toolkit"
import { createAppSlice } from "../../app/createAppSlice"

export interface NavBarSliceState {
  status: "editing" | "started" | "stopped"
  horizontallyFlipped: boolean
  verticallyFlipped: boolean
  fontSize: number
  margin: number
  opacity: number
  scrollOffset: number
  remember: boolean
  storageError: boolean
  listening: boolean
}

const initialState: NavBarSliceState = {
  status: "stopped",
  horizontallyFlipped: false,
  verticallyFlipped: false,
  fontSize: window.innerWidth < 650 ? 25 : 40,
  margin: window.innerWidth < 650 ? 20 : 60,
  opacity: 100,
  scrollOffset: 100,
  remember: true,
  storageError: false,
  listening: false,
}

export const navbarSlice = createAppSlice({
  name: "navbar",

  // `createSlice` will infer the state type from the `initialState` argument
  initialState,

  // The `reducers` field lets us define reducers and generate associated actions
  reducers: create => ({
    resetDisplay: create.reducer(state => {
      const { remember, storageError } = state
      Object.assign(state, initialState, { remember, storageError })
    }),
    setRemember: create.reducer((state, action: PayloadAction<boolean>) => {
      state.remember = action.payload
    }),
    storageFailed: create.reducer(state => {
      state.storageError = true
    }),
    toggleEdit: create.reducer(state => {
      if (state.status === "editing") {
        state.status = "stopped"
      } else {
        state.status = "editing"
      }
    }),

    microphoneReady: create.reducer(state => {
      state.listening = true
    }),
    start: create.reducer(state => {
      state.listening = false
      state.status = "started"
    }),

    stop: create.reducer(state => {
      state.status = "stopped"
    }),

    flipHorizontally: create.reducer(state => {
      state.horizontallyFlipped = !state.horizontallyFlipped
    }),

    flipVertically: create.reducer(state => {
      state.verticallyFlipped = !state.verticallyFlipped
    }),

    setFontSize: create.reducer((state, action: PayloadAction<number>) => {
      state.fontSize = action.payload
    }),

    setMargin: create.reducer((state, action: PayloadAction<number>) => {
      state.margin = action.payload
    }),

    setOpacity: create.reducer((state, action: PayloadAction<number>) => {
      state.opacity = action.payload
    }),

    setScrollOffset: create.reducer((state, action: PayloadAction<number>) => {
      state.scrollOffset = action.payload
    }),
  }),

  selectors: {
    selectStatus: state => state.status,
    selectFontSize: state => state.fontSize,
    selectMargin: state => state.margin,
    selectHorizontallyFlipped: state => state.horizontallyFlipped,
    selectVerticallyFlipped: state => state.verticallyFlipped,
    selectOpacity: state => state.opacity,
    selectScrollOffset: state => state.scrollOffset,
  },
})

// Action creators are generated for each case reducer function.
export const {
  resetDisplay,
  setRemember,
  storageFailed,
  microphoneReady,
  toggleEdit,
  start,
  stop,
  flipHorizontally,
  flipVertically,
  setFontSize,
  setMargin,
  setOpacity,
  setScrollOffset,
} = navbarSlice.actions

export const {
  selectStatus,
  selectFontSize,
  selectMargin,
  selectHorizontallyFlipped,
  selectVerticallyFlipped,
  selectOpacity,
  selectScrollOffset,
} = navbarSlice.selectors
