/** Why a command could not be carried out. The message is shown to the user. */
export class PageProblem extends Error {
  /**
   * `true` when the page did not behave the way we know it, which suggests that the site has changed.
   * `false` for everyday reasons, such as a model that is not on offer.
   */
  readonly isFault: boolean;

  constructor(message: string, { isFault }: { readonly isFault: boolean }) {
    super(message);
    this.name = 'PageProblem';
    this.isFault = isFault;
  }
}
