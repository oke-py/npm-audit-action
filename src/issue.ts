export type GetIssuesFunc = (options: {
  owner: string
  repo: string
  state: 'open' | 'closed' | 'all' | undefined
  per_page?: number
  page?: number
}) => Promise<{
  data: Array<{ title: string; number: number; body?: string | null }>
}>

export type ExistingIssue = {
  number: number
  body?: string | null
}

export async function getExistingIssue(
  getIssues: GetIssuesFunc,
  repo: {
    owner: string
    repo: string
  },
  issueTitle: string
): Promise<ExistingIssue | null> {
  // Page through every open issue: the first page alone misses an older
  // issue once enough newer issues have been opened after it
  const perPage = 100
  for (let page = 1; ; page++) {
    const { data: issues } = await getIssues({
      ...repo,
      state: 'open',
      per_page: perPage,
      page
    })

    const iss = issues.find((i) => i.title === issueTitle)
    if (iss) {
      return { number: iss.number, body: iss.body }
    }
    if (issues.length < perPage) {
      return null
    }
  }
}

// Hidden marker embedded in bodies posted by this action so that the previous
// report can be identified when dedupe_comments is enabled
export const REPORT_MARKER = '<!-- npm-audit-action -->'

export function appendReportMarker(body: string): string {
  return `${body}\n\n${REPORT_MARKER}`
}

// Length appendReportMarker adds to a body; reserved when truncating the
// audit output so the final body stays within the GitHub limit
export const REPORT_MARKER_LENGTH = appendReportMarker('').length

export type ListCommentsFunc = (options: {
  owner: string
  repo: string
  issue_number: number
  per_page?: number
  page?: number
}) => Promise<{ data: Array<{ body?: string | null }> }>

// GitHub may return bodies with CRLF line endings
function normalizeBody(body: string): string {
  return body.replace(/\r\n/g, '\n').trim()
}

export async function isReportUnchanged(
  listComments: ListCommentsFunc,
  repo: {
    owner: string
    repo: string
  },
  existingIssue: ExistingIssue,
  newBody: string
): Promise<boolean> {
  let lastReport =
    existingIssue.body?.includes(REPORT_MARKER) === true
      ? existingIssue.body
      : null

  const perPage = 100
  for (let page = 1; ; page++) {
    const { data: comments } = await listComments({
      ...repo,
      issue_number: existingIssue.number,
      per_page: perPage,
      page
    })
    for (const comment of comments) {
      if (comment.body?.includes(REPORT_MARKER)) {
        lastReport = comment.body
      }
    }
    if (comments.length < perPage) {
      break
    }
  }

  return (
    lastReport !== null && normalizeBody(lastReport) === normalizeBody(newBody)
  )
}
