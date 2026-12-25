import { Hono } from 'hono'
import { z } from 'zod'
import { financePage } from '../../contracts/finance'
import { reportOverview } from '../../modules/reports/application/overview'
import { isReportPeriod } from '../../modules/reports/domain/period'
import type { HttpEnv } from './context'

const overviewQuery = financePage.extend({
  period: z.string().refine(isReportPeriod).optional(),
  limit: financePage.shape.limit.default(5),
})

export const reportsApi = new Hono<HttpEnv>()

reportsApi.get('/reports/overview', async (c) => {
  const { period, page, limit } = overviewQuery.parse(c.req.query())
  const { reports, day } = c.var.services
  return c.json(await reportOverview(reports, period ?? day.date.slice(0, 7), page, limit))
})
