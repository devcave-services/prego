import type { StandardsData } from '@/domain/standards'
import { Standards } from '@/domain/standards'
import standards from './fixtures/standards.json'

// The app takes them from the API before it shows anything...
Standards.use(standards as StandardsData)
