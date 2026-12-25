/**
 * What the remote controls of Chrome (DevTools protocol) and Firefox (WebDriver BiDi) have in common:
 * numbered commands, their answers, and events, all as JSON.
 */

export type Params = Readonly<Record<string, unknown>>;

export interface Event {
  readonly method: string;
  readonly params: Params;
  /** Chrome only: which tab it is about. */
  readonly sessionId?: string;
}

type Message = Event | { readonly id: number; readonly result?: unknown; readonly error?: unknown };

export class Connection {
  readonly #send: (text: string) => void;
  readonly #onEvent: (event: Event) => void;
  readonly #waiting = new Map<number, PromiseWithResolvers<unknown>>();
  #lastId = 0;
  #end: Error | null = null;

  constructor(send: (text: string) => void, onEvent: (event: Event) => void) {
    this.#send = send;
    this.#onEvent = onEvent;
  }

  /** The caller names the shape of the answer. Commands arrive in the order in which they were sent. */
  call(method: string, params: Params = {}, address: { readonly sessionId?: string } = {}): Promise<unknown> {
    if (this.#end !== null) return Promise.reject(this.#end);
    const answer = Promise.withResolvers<unknown>();
    const id = ++this.#lastId;
    this.#waiting.set(id, answer);
    this.#send(JSON.stringify({ id, method, params, ...address }));
    return answer.promise;
  }

  receive(text: string): void {
    const message = JSON.parse(text) as Message;
    if (!('id' in message)) {
      this.#onEvent(message);
      return;
    }
    const answer = this.#waiting.get(message.id);
    this.#waiting.delete(message.id);
    if (message.error === undefined) answer?.resolve(message.result);
    else answer?.reject(new Error(`The browser refused a command: ${text}`));
  }

  /** Commands still waiting for an answer, and all later ones, fail with this error. */
  end(error: Error): void {
    this.#end ??= error;
    for (const { reject } of this.#waiting.values()) reject(this.#end);
    this.#waiting.clear();
  }
}
