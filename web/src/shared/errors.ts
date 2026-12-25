// Kesalahan yang memang aman untuk ditampilkan. Detail SQL dan kredensial tidak masuk ke pesan.
export class MutationError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 413 | 415 | 422 | 503,
    message: string,
  ) {
    super(message)
  }
}
