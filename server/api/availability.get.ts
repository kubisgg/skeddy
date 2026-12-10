import { readAvailability } from '../utils/availability.ts'

export default defineEventHandler(event => readAvailability(getQuery(event)))
