import { describe, expect, it } from 'vitest';
import { classifyFfmpegError, classifyFsError } from '../../src/core/errors';

describe('classifyFfmpegError', () => {
  it.each([
    ['av_interleaved_write_frame(): No space left on device', 'DISK_FULL'],
    ['x.mp4: Permission denied', 'ACCESS_DENIED'],
    ['moov atom not found', 'UNREADABLE'],
    ['Invalid data found when processing input', 'UNREADABLE'],
    ["Stream map '0:1' matches no streams.", 'NO_AUDIO'],
    ['Could not find tag for codec pcm in stream #0', 'COPY_INCOMPATIBLE'],
    ['x.mp4: No such file or directory', 'SOURCE_MISSING'],
    ['otra cosa', 'UNKNOWN'],
  ])('%s → %s', (message, code) => {
    expect(classifyFfmpegError(message)).toBe(code);
  });
});

describe('classifyFsError', () => {
  it.each([
    ['ENOSPC', 'DISK_FULL'],
    ['EPERM', 'ACCESS_DENIED'],
    ['EACCES', 'ACCESS_DENIED'],
    ['ENOENT', 'DESTINATION_UNAVAILABLE'],
    ['EXDEV', 'UNKNOWN'],
  ])('%s → %s', (code, expected) => {
    expect(classifyFsError({ code })).toBe(expected);
  });
});
