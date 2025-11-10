export interface PersistedInputs {
  discordName?: string;
  referenceLink?: string;
}

const INPUTS_KEY = "etsyExportInputs";

const memoryStore: Record<string, unknown> = {};

function getStorageArea() {
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    return chrome.storage.local;
  }
  return null;
}

export async function getUserInputs(): Promise<PersistedInputs> {
  const storage = getStorageArea();
  if (!storage) {
    return (memoryStore[INPUTS_KEY] as PersistedInputs) ?? {};
  }
  const result = await storage.get(INPUTS_KEY);
  return (result?.[INPUTS_KEY] as PersistedInputs | undefined) ?? {};
}

export async function saveUserInputs(inputs: PersistedInputs): Promise<void> {
  const storage = getStorageArea();
  if (!storage) {
    memoryStore[INPUTS_KEY] = inputs;
    return;
  }
  await storage.set({ [INPUTS_KEY]: inputs });
}

export async function clearUserCache(): Promise<void> {
  const storage = getStorageArea();
  if (!storage) {
    delete memoryStore[INPUTS_KEY];
    return;
  }
  await storage.remove([INPUTS_KEY]);
}
