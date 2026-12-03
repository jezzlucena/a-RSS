/** One server-sent event: its `event` name (`message` when the server sent none) and `data`. */
export interface SseEvent {
  event: string;
  data: string;
}

/**
 * Incremental parser for the text/event-stream format. Feed it decoded chunks in any size;
 * it dispatches an event per blank line. Multi-line `data:` fields are joined with newlines,
 * comment lines (`:`) are ignored, and `id`/`retry` fields are accepted but unused.
 */
export function createSseParser(onEvent: (event: SseEvent) => void): {
  push: (chunk: string) => void;
  end: () => void;
} {
  let buffer = '';
  let eventName = '';
  let data: string[] = [];

  const dispatch = () => {
    if (data.length > 0) onEvent({ event: eventName || 'message', data: data.join('\n') });
    eventName = '';
    data = [];
  };

  const handleLine = (rawLine: string) => {
    const line = rawLine.replace(/\r$/, '');
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value;
    else if (field === 'data') data.push(value);
  };

  return {
    push(chunk) {
      buffer += chunk;
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        handleLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
      }
    },
    end() {
      if (buffer) handleLine(buffer);
      buffer = '';
      dispatch();
    },
  };
}
