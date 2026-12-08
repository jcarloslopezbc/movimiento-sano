# Paid technique reviews

Students buy one review by card, upload a video of an exercise, and the coach answers in writing
within 3 business days. Each video is deleted 30 days after the answer. Spec:
`odd/tasks/e15-technique-review.md`; flow: `docs/technical-spec.md` §5.7.

## Bunny Stream: a separate private library

1. In Bunny: Stream, Add Video Library (for example "Revisiones de técnica"). Keep it separate from
   the program library: its videos are the students' own.
2. In the new library, Security: enable **Token authentication** (embeds only play with a signed
   link) and copy the **Token authentication key**.
3. API: copy the **Library ID** and the library's **API key**.

## Environment (app service in Coolify)

| Variable | Notes |
| --- | --- |
| `BUNNY_REVIEW_LIBRARY_ID` | Required. Id of the review library. |
| `BUNNY_REVIEW_API_KEY` | Required. API key of the review library (not the program library's). |
| `BUNNY_REVIEW_EMBED_TOKEN_KEY` | Required in production. Signs the expiring player links for the student and the coach. |
| `BUNNY_REVIEW_TUS_URL` | Optional, default `https://video.bunnycdn.com/tusupload`. |
| `CRON_SECRET` | Required for the retention task (same secret as the alerts digest). |
| `REVIEW_EMAIL_FROM` | Optional sender of "Tu revisión de técnica está lista", default `Movimiento Sano <revisiones@mail.lauravizcaya.com>`. Needs `RESEND_API_KEY` and `APP_URL`. |

Stripe needs nothing new: the review checkout uses the same keys and the same webhook endpoint
(`checkout.session.completed`).

Then, in `/admin/revisiones`, set the price and tick **A la venta**. Until then students do not see
the offer.

## Retention task (Coolify)

In the app resource: Scheduled Tasks, Add.

- Name: `review-videos`
- Frequency: daily, for example `0 9 * * *` (03:00 Mexico City).
- Command (runs inside the app container):

  ```sh
  sh -c 'curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/review-videos'
  ```

  Without `curl`, use the `node -e "fetch(...)"` form shown in `docs/operations/alerts-digest.md`.

Each run deletes up to 50 videos answered more than 30 days ago and marks them; a video Bunny no
longer has counts as deleted. Responses: `401` wrong or missing secret; `500` `CRON_SECRET` or the
review library not configured, or some video could not be deleted (it is retried on the next run);
`200` with `{ "deleted": n, "failed": 0 }`.
