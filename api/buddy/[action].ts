// Every STEAM Buddy address (/api/buddy/...) as ONE serverless function.
// See server/buddyRoutes.ts.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { buddyDispatch } from '../../server/buddyRoutes.js'

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await buddyDispatch(req, res)
}
