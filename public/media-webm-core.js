function readVint(view, offset, stripMarker) {
  if (offset >= view.byteLength) throw new Error("Truncated EBML variable integer.");
  const first = view.getUint8(offset);
  let mask = 0x80, length = 1;
  while (length <= 8 && (first & mask) === 0) { mask >>= 1; length++; }
  if (length > 8 || offset + length > view.byteLength) throw new Error("Invalid EBML variable integer.");
  const firstPayload = first & (stripMarker ? mask - 1 : 0xff);
  let value = firstPayload;
  let unknown = stripMarker && firstPayload === mask - 1;
  for (let i = 1; i < length; i++) {
    const byte = view.getUint8(offset + i);
    value = value * 256 + byte;
    if (byte !== 0xff) unknown = false;
  }
  if (!unknown && !Number.isSafeInteger(value)) throw new Error("EBML element exceeds safe parser bounds.");
  return { value: unknown ? 0 : value, length, unknown };
}
function elementAt(view, offset, parentEnd) {
  const id = readVint(view, offset, false);
  const size = readVint(view, offset + id.length, true);
  const dataStart = offset + id.length + size.length;
  const dataEnd = size.unknown ? parentEnd : dataStart + size.value;
  if (dataEnd > parentEnd || dataEnd < dataStart) throw new Error("EBML element exceeds its parent.");
  return { id: id.value, dataStart, dataEnd, next: dataEnd };
}
function children(view, start, end) {
  const result = [];
  let offset = start, guard = 0;
  while (offset < end && guard++ < 10000) {
    const element = elementAt(view, offset, end);
    if (element.next <= offset) throw new Error("Invalid EBML element boundary.");
    result.push(element); offset = element.next;
  }
  if (offset !== end) throw new Error("Malformed EBML child sequence.");
  return result;
}
function unsignedValue(view, element) {
  const length = element.dataEnd - element.dataStart;
  if (length < 1 || length > 4) throw new Error("Invalid EBML track type value.");
  let value = 0;
  for (let i = element.dataStart; i < element.dataEnd; i++) value = value * 256 + view.getUint8(i);
  return value;
}
export function getWebmTrackTypes(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 16) throw new Error("Recording is too small to be a WebM file.");
  const view = new DataView(buffer);
  const top = children(view, 0, view.byteLength);
  const segment = top.find(item => item.id === 0x18538067);
  if (!segment) throw new Error("WebM Segment header was not found.");
  const tracks = children(view, segment.dataStart, segment.dataEnd).find(item => item.id === 0x1654ae6b);
  if (!tracks) throw new Error("WebM Tracks metadata was not found.");
  return children(view, tracks.dataStart, tracks.dataEnd)
    .filter(item => item.id === 0xae)
    .map(entry => children(view, entry.dataStart, entry.dataEnd).find(item => item.id === 0x83))
    .filter(Boolean)
    .map(item => unsignedValue(view, item));
}
