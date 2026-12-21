/** A picture the office serves from a file of its own (a changed one, or a book's): its bytes and type, or why not. */
export type ImageResult = { type: string; body: Buffer } | { status: number; error: string };
