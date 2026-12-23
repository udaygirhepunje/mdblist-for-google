export const SETTINGS_STORAGE_KEY = 'mdblist_settings_v1';

export interface ExtensionSettings {
  lazyLookup: boolean;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  lazyLookup: false,
};

export interface SettingsStorageLike {
  get(
    keys?: string | string[] | Record<string, unknown> | null,
  ): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export function normalizeSettings(raw: unknown): ExtensionSettings {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_SETTINGS };
  }
  const record = raw as Partial<ExtensionSettings>;
  return {
    lazyLookup:
      typeof record.lazyLookup === 'boolean'
        ? record.lazyLookup
        : DEFAULT_SETTINGS.lazyLookup,
  };
}

export async function getSettings(
  storage: SettingsStorageLike,
): Promise<ExtensionSettings> {
  const result = await storage.get(SETTINGS_STORAGE_KEY);
  return normalizeSettings(result[SETTINGS_STORAGE_KEY]);
}

export async function setSettings(
  storage: SettingsStorageLike,
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings(storage);
  const next: ExtensionSettings = {
    lazyLookup:
      typeof patch.lazyLookup === 'boolean'
        ? patch.lazyLookup
        : current.lazyLookup,
  };
  await storage.set({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}
