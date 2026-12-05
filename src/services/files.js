/**
 * Клиент файлового сервиса (chickchirick-files).
 *
 * Бинарники хранятся в SeaweedFS/S3 по UUID.
 * Messages-сервис хранит только связку message_id ↔ file_uuid.
 *
 * Dev-прокси Vite: /api/files → VITE_FILES_URL || http://<VITE_API_HOST>:8086
 */

const FILES_PREFIX = '/api/files'

/**
 * URL для скачивания/отображения файла по UUID.
 * @param {string} fileUuid
 * @returns {string}
 */
export function getFileUrl(fileUuid) {
  if (!fileUuid) return ''
  return `${FILES_PREFIX}/file/${encodeURIComponent(fileUuid)}`
}

function networkErrorMessage(err, url) {
  const name = err?.name || ''
  const msg = err?.message || String(err || '')
  // Firefox: "NetworkError when attempting to fetch resource."
  // Chrome: "Failed to fetch"
  const isNetwork =
    name === 'TypeError' ||
    name === 'NetworkError' ||
    /failed to fetch|networkerror|load failed|network request failed/i.test(msg)

  if (!isNetwork) return msg || 'Upload failed'

  return [
    'Сеть: не удалось связаться с files-сервисом.',
    `Запрос: ${url}`,
    'Проверьте:',
    '1) files-сервис запущен и слушает 0.0.0.0 (не только 127.0.0.1),',
    '2) Vite прокси: VITE_API_HOST / VITE_FILES_URL указывает на этот хост,',
    '3) с машины, где крутится Vite: curl -v "$VITE_FILES_URL/file/test",',
    '4) firewall / другой порт.',
    `(${msg})`
  ].join(' ')
}

/**
 * Загрузить файл в файловый сервис под заданным UUID.
 * @param {string} fileUuid — клиентский UUID (randomUUID())
 * @param {File|Blob} file
 * @returns {Promise<{ filename: string }>}
 */
export async function uploadFile(fileUuid, file) {
  if (!fileUuid) throw new Error('fileUuid is required')
  if (!file) throw new Error('file is required')

  const url = `${FILES_PREFIX}/file/${encodeURIComponent(fileUuid)}`
  const form = new FormData()
  form.append('file', file, file.name || 'file')

  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      body: form
    })
  } catch (err) {
    console.error('[files] upload network error', { url, err })
    throw new Error(networkErrorMessage(err, url))
  }

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    const msg =
      data.error ||
      data.errors?.[0]?.message ||
      `Upload failed: ${res.status} ${res.statusText || ''}`.trim()
    // 502/504 almost always = vite proxy cannot reach backend
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `${msg}. Vite-прокси не достучался до files-сервиса. ` +
          'Проверьте, что сервис запущен и VITE_FILES_URL / VITE_API_HOST верный.'
      )
    }
    throw new Error(msg)
  }

  const data = await res.json().catch(() => ({}))
  return {
    filename: data.filename || file.name || 'file'
  }
}

/**
 * Удалить файл из файлового сервиса.
 * @param {string} fileUuid
 */
export async function deleteFile(fileUuid) {
  if (!fileUuid) return
  const url = `${FILES_PREFIX}/file/${encodeURIComponent(fileUuid)}`
  let res
  try {
    res = await fetch(url, {
      method: 'DELETE',
      credentials: 'include'
    })
  } catch (err) {
    console.error('[files] delete network error', { url, err })
    throw new Error(networkErrorMessage(err, url))
  }
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || `Delete file failed: ${res.status}`)
  }
}

/**
 * Привязать UUID файла к сообщению в messages-сервисе (метаданные).
 * @param {number} messageId
 * @param {string} fileUuid
 */
export async function linkFileToMessage(messageId, fileUuid) {
  const id = Number(messageId)
  if (!id || !fileUuid) return

  try {
    const res = await fetch('/api/messages/file', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message_id: id,
        file_uuid: fileUuid
      })
    })
    if (!res.ok) {
      console.warn('linkFileToMessage failed', res.status)
    }
  } catch (err) {
    console.warn('linkFileToMessage network error', err)
  }
}

/**
 * Проверка доступности files через тот же origin/прокси, что и upload.
 * @returns {Promise<{ ok: boolean, status?: number, error?: string }>}
 */
export async function pingFiles() {
  const url = `${FILES_PREFIX}/`
  try {
    const res = await fetch(url, { method: 'GET', credentials: 'include' })
    return { ok: res.ok || res.status === 404 || res.status === 405, status: res.status }
  } catch (err) {
    return { ok: false, error: networkErrorMessage(err, url) }
  }
}

/** Расширения / эвристики типов файлов */
export function isImageFilename(filename) {
  return /\.(png|jpe?g|gif|webp|bmp|svg|heic|heif|avif)$/i.test(String(filename || ''))
}

export function isAudioFilename(filename) {
  return /\.(mp3|ogg|wav|m4a|aac|flac|opus|webm)$/i.test(String(filename || ''))
}

export function isVideoFilename(filename) {
  return /\.(mp4|webm|mov|m4v|mkv|avi)$/i.test(String(filename || ''))
}

export function isVoiceFilename(filename) {
  return /^voice-|^audio-message-|\.ogg$/i.test(String(filename || ''))
}

/**
 * @param {{ fileName?: string, contentType?: string }} meta
 * @returns {'image'|'audio'|'video'|'file'}
 */
export function detectMediaKind(meta = {}) {
  const name = meta.fileName || ''
  const type = String(meta.contentType || '').toLowerCase()
  if (type.startsWith('image/') || isImageFilename(name)) return 'image'
  if (type.startsWith('audio/') || isAudioFilename(name)) return 'audio'
  if (type.startsWith('video/') || isVideoFilename(name)) return 'video'
  return 'file'
}
