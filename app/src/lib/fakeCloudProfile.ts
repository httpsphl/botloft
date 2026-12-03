// The fake daemon's account profile (spec 47.6), in memory: a name and a
// picture, kept as the data URL the app was given.

import type { FakeBotloft, Handlers } from "./fake";

type ProfileMethods = "cloud.profile_set" | "cloud.photo_set" | "cloud.photo_clear" | "cloud.photo";

interface ProfileState {
  name: string | null;
  photo: string | null;
  photoAt: number | null;
}

const states = new WeakMap<FakeBotloft, ProfileState>();

export function fakeProfile(fake: FakeBotloft): ProfileState {
  let state = states.get(fake);
  if (!state) {
    state = { name: null, photo: null, photoAt: null };
    states.set(fake, state);
  }
  return state;
}

function told(fake: FakeBotloft): void {
  const state = fakeProfile(fake);
  const params: { name?: string; photoAt?: number } = {};
  if (state.name) params.name = state.name;
  if (state.photoAt !== null) params.photoAt = state.photoAt;
  fake.emit({ name: "cloud.profile", params });
}

/** The account left this computer. */
export function forgetFakeProfile(fake: FakeBotloft): void {
  states.delete(fake);
}

export function profileHandlers(fake: FakeBotloft): Pick<Handlers, ProfileMethods> {
  return {
    "cloud.profile_set": ({ name }) => {
      fakeProfile(fake).name = name.trim() || null;
      told(fake);
      return null;
    },
    "cloud.photo_set": ({ image }) => {
      const state = fakeProfile(fake);
      state.photo = `data:${image.mediaType};base64,${image.data}`;
      state.photoAt = fake.now;
      told(fake);
      return null;
    },
    "cloud.photo_clear": () => {
      const state = fakeProfile(fake);
      state.photo = null;
      state.photoAt = null;
      told(fake);
      return null;
    },
    "cloud.photo": () => {
      const photo = fakeProfile(fake).photo;
      return photo ? { url: photo } : {};
    },
  };
}
