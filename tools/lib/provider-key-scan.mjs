// Generated utility CSS contains “mask-image-…”. Ignore only these complete
// class tokens, not every key-shaped string embedded in another identifier.
export function hasProviderKeyShape(text) {
  const remaining = text.replace(/\bmask-image-(?:linear|radial|conic)-(?:from|to)-(?:color|pos)(?![A-Za-z0-9_-])/g, ' ');
  return /sk-[A-Za-z0-9_-]{20,}/.test(remaining);
}
