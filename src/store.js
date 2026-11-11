import { constants as fsConstants } from 'node:fs';
import { chmod, lstat, mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hashToken } from './credentials.js';

const INITIAL_STATE = Object.freeze({ schemaVersion: 1, devices: {}, documents: {} });

function validateState(value) {
  if (!value || value.schemaVersion !== 1 || typeof value.devices !== 'object' ||
      value.devices === null || Array.isArray(value.devices) || typeof value.documents !== 'object' ||
      value.documents === null || Array.isArray(value.documents)) {
    throw new Error('The Brightdesk Services state file has an unsupported or invalid format.');
  }
  return value;
}

export class JsonStateStore {
  #filePath;
  #state = structuredClone(INITIAL_STATE);
  #queue = Promise.resolve();

  constructor(filePath) {
    if (typeof filePath !== 'string' || filePath.length === 0) {
      throw new TypeError('A state file path is required.');
    }
    this.#filePath = filePath;
  }

  async initialize() {
    const directory = dirname(this.#filePath);
    await mkdir(directory, { recursive: true, mode: 0o700 });

    const directoryInfo = await lstat(directory);
    if (directoryInfo.isSymbolicLink() || !directoryInfo.isDirectory()) {
      throw new Error('The Brightdesk Services state directory must be a real directory, not a symbolic link.');
    }
    if (process.platform !== 'win32') await chmod(directory, 0o700);

    let stateHandle;
    try {
      const fileInfo = await lstat(this.#filePath);
      if (fileInfo.isSymbolicLink() || !fileInfo.isFile()) {
        throw new Error('The Brightdesk Services state file must be a regular file, not a symbolic link.');
      }

      const flags = process.platform !== 'win32' && typeof fsConstants.O_NOFOLLOW === 'number'
        ? fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW
        : 'r';
      stateHandle = await open(this.#filePath, flags);
      const openedFileInfo = await stateHandle.stat();
      if (!openedFileInfo.isFile()) {
        throw new Error('The Brightdesk Services state file must be a regular file.');
      }
      if (process.platform !== 'win32') await stateHandle.chmod(0o600);

      const contents = await stateHandle.readFile('utf8');
      this.#state = validateState(JSON.parse(contents));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      this.#state = structuredClone(INITIAL_STATE);
      await this.#persist(this.#state);
    } finally {
      if (stateHandle) await stateHandle.close();
    }
  }

  async #persist(state) {
    const temporaryPath = join(dirname(this.#filePath), '.' + basename(this.#filePath) + '.' + randomUUID() + '.tmp');
    let handle;
    try {
      handle = await open(temporaryPath, 'wx', 0o600);
      await handle.writeFile(JSON.stringify(state, null, 2) + '\n', 'utf8');
      await handle.sync();
      await handle.close();
      handle = undefined;
      await rename(temporaryPath, this.#filePath);
    } finally {
      if (handle) await handle.close().catch(() => {});
      await rm(temporaryPath, { force: true }).catch(() => {});
    }
  }

  async #mutate(mutator) {
    let result;
    const operation = this.#queue.then(async () => {
      const nextState = structuredClone(this.#state);
      result = await mutator(nextState);
      await this.#persist(nextState);
      this.#state = nextState;
    });
    this.#queue = operation.catch(() => {});
    await operation;
    return structuredClone(result);
  }

  async #read(reader) {
    await this.#queue;
    return structuredClone(await reader(this.#state));
  }

  async createDevice(device) {
    return this.#mutate((state) => {
      if (state.devices[device.id]) throw new Error('Device identifier collision.');
      state.devices[device.id] = device;
      return device;
    });
  }

  async findDeviceByToken(token) {
    const tokenHash = hashToken(token);
    return this.#read((state) => Object.values(state.devices).find(
      (device) => device.tokenHash === tokenHash && device.revokedAt === null
    ) ?? null);
  }

  async listDevices() {
    return this.#read((state) => Object.values(state.devices));
  }

  async revokeDevice(deviceId, revokedAt = new Date().toISOString()) {
    return this.#mutate((state) => {
      if (!Object.hasOwn(state.devices, deviceId)) return null;
      const device = state.devices[deviceId];
      if (!device) return null;
      device.revokedAt = device.revokedAt ?? revokedAt;
      return { id: device.id, revokedAt: device.revokedAt };
    });
  }

  async getSyncDocument(documentKey) {
    return this.#read((state) => state.documents[documentKey] ?? null);
  }

  async putSyncDocument({ documentKey, expectedRevision, ciphertext, writerDeviceId }) {
    return this.#mutate((state) => {
      const current = state.documents[documentKey] ?? null;
      const currentRevision = current?.revision ?? 0;
      if (expectedRevision !== currentRevision) {
        return { conflict: true, currentRevision };
      }
      const document = {
        revision: currentRevision + 1,
        ciphertext,
        updatedAt: new Date().toISOString(),
        writerDeviceId
      };
      state.documents[documentKey] = document;
      return { conflict: false, document };
    });
  }
}
