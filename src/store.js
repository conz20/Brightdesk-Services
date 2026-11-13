import { constants as fsConstants } from 'node:fs';
import { chmod, lstat, mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hashToken } from './credentials.js';
import { MAX_CIPHERTEXT_BYTES, PRODUCT_IDS } from './constants.js';

const INITIAL_STATE = Object.freeze({ schemaVersion: 1, devices: {}, documents: {} });
const DEVICE_ID_PATTERN = /^dev_[a-f0-9]{24}$/;
const TOKEN_HASH_PATTERN = /^[a-f0-9]{64}$/;
const PRODUCT_SET = new Set(PRODUCT_IDS);
const DEVICE_KEYS = ['id', 'name', 'products', 'workspaceId', 'tokenHash', 'createdAt', 'revokedAt'];
const DOCUMENT_KEYS = ['revision', 'ciphertext', 'updatedAt', 'writerDeviceId'];
const STATE_KEYS = ['schemaVersion', 'devices', 'documents'];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(value, expectedKeys) {
  const keys = Object.keys(value);
  return keys.length === expectedKeys.length && expectedKeys.every(key => Object.hasOwn(value, key));
}

function isIsoTimestamp(value) {
  if (typeof value !== 'string') return false;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === value;
}

function isSafeWorkspaceId(value) {
  return typeof value === 'string' &&
    /^[A-Za-z0-9._:-]{1,64}$/.test(value) &&
    value !== '.' && value !== '..';
}

function parseSyncDocumentScopeKey(mapKey) {
  let workspaceId;
  let productId;
  let documentId;

  if (mapKey.startsWith('[')) {
    let tuple;
    try {
      tuple = JSON.parse(mapKey);
    } catch {
      return null;
    }
    if (!Array.isArray(tuple) || tuple.length !== 3 ||
        tuple.some(value => typeof value !== 'string') ||
        JSON.stringify(tuple) !== mapKey) {
      return null;
    }
    [workspaceId, productId, documentId] = tuple;
  } else {
    const parts = mapKey.split(':');
    if (parts.length !== 3) return null;
    [workspaceId, productId, documentId] = parts;
  }

  if (!isSafeWorkspaceId(workspaceId) || !PRODUCT_SET.has(productId) ||
      typeof documentId !== 'string' ||
      !/^[A-Za-z0-9._:-]{1,128}$/.test(documentId) ||
      documentId === '.' || documentId === '..') {
    return null;
  }

  const expectedKey = workspaceId.includes(':') || documentId.includes(':')
    ? JSON.stringify([workspaceId, productId, documentId])
    : workspaceId + ':' + productId + ':' + documentId;
  return expectedKey === mapKey ? { workspaceId, productId } : null;
}

function validateDeviceRecord(mapKey, device) {
  if (!isRecord(device) || !hasExactKeys(device, DEVICE_KEYS)) {
    throw new Error('The Brightdesk Services state file contains an invalid device record.');
  }
  if (!DEVICE_ID_PATTERN.test(mapKey) || device.id !== mapKey) {
    throw new Error('The Brightdesk Services device map key does not match its record id.');
  }
  if (typeof device.name !== 'string' || device.name.trim().length === 0 ||
      device.name !== device.name.trim() || device.name.length > 80) {
    throw new Error('The Brightdesk Services state file contains an invalid device record.');
  }
  if (!Array.isArray(device.products) || device.products.length < 1 ||
      device.products.length > PRODUCT_IDS.length ||
      device.products.some(product => !PRODUCT_SET.has(product)) ||
      new Set(device.products).size !== device.products.length) {
    throw new Error('The Brightdesk Services state file contains an invalid device record.');
  }
  if (!isSafeWorkspaceId(device.workspaceId) || !TOKEN_HASH_PATTERN.test(device.tokenHash) ||
      !isIsoTimestamp(device.createdAt) ||
      (device.revokedAt !== null && !isIsoTimestamp(device.revokedAt))) {
    throw new Error('The Brightdesk Services state file contains an invalid device record.');
  }
}

function validateDocumentRecord(mapKey, document, devices) {
  if (typeof mapKey !== 'string' || mapKey.length === 0 || mapKey.length > 256 ||
      /[\x00-\x1f]/.test(mapKey) ||
      !isRecord(document) || !hasExactKeys(document, DOCUMENT_KEYS)) {
    throw new Error('The Brightdesk Services state file contains an invalid document record.');
  }
  if (!Number.isSafeInteger(document.revision) || document.revision < 1 ||
      typeof document.ciphertext !== 'string' ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(document.ciphertext) ||
      !isIsoTimestamp(document.updatedAt) ||
      typeof document.writerDeviceId !== 'string' || !DEVICE_ID_PATTERN.test(document.writerDeviceId)) {
    throw new Error('The Brightdesk Services state file contains an invalid document record.');
  }
  const decoded = Buffer.from(document.ciphertext, 'base64');
  if (decoded.length === 0 || decoded.length > MAX_CIPHERTEXT_BYTES ||
      decoded.toString('base64') !== document.ciphertext) {
    throw new Error('The Brightdesk Services state file contains an invalid document record.');
  }
  const writerDevice = devices[document.writerDeviceId];
  if (!writerDevice) {
    throw new Error('The Brightdesk Services document record references an unknown writer device.');
  }
  const scope = parseSyncDocumentScopeKey(mapKey);
  if (!scope || writerDevice.workspaceId !== scope.workspaceId ||
      !writerDevice.products.includes(scope.productId)) {
    throw new Error('The Brightdesk Services document record is outside its writer device scope.');
  }
}

function validateState(value) {
  if (!isRecord(value) || !hasExactKeys(value, STATE_KEYS) || value.schemaVersion !== 1 ||
      !isRecord(value.devices) || !isRecord(value.documents)) {
    throw new Error('The Brightdesk Services state file has an unsupported or invalid format.');
  }

  for (const [mapKey, device] of Object.entries(value.devices)) {
    validateDeviceRecord(mapKey, device);
  }
  for (const [mapKey, document] of Object.entries(value.documents)) {
    validateDocumentRecord(mapKey, document, value.devices);
  }
  return value;
}

export class JsonStateStore {
  #filePath;
  #openFile;
  #state = structuredClone(INITIAL_STATE);
  #queue = Promise.resolve();

  constructor(filePath, { openFile = open } = {}) {
    if (typeof filePath !== 'string' || filePath.length === 0) {
      throw new TypeError('A state file path is required.');
    }
    if (typeof openFile !== 'function') {
      throw new TypeError('openFile must be a file-opening function.');
    }
    this.#filePath = filePath;
    this.#openFile = openFile;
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
      stateHandle = await this.#openFile(this.#filePath, flags);
      const openedFileInfo = await stateHandle.stat();
      const currentFileInfo = await lstat(this.#filePath);
      if (!openedFileInfo.isFile()
          || openedFileInfo.dev !== fileInfo.dev
          || openedFileInfo.ino !== fileInfo.ino
          || openedFileInfo.size !== fileInfo.size
          || currentFileInfo.isSymbolicLink()
          || !currentFileInfo.isFile()
          || currentFileInfo.dev !== openedFileInfo.dev
          || currentFileInfo.ino !== openedFileInfo.ino
          || currentFileInfo.size !== openedFileInfo.size) {
        throw new Error('The Brightdesk Services state file changed during verification.');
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
