import type { Services } from '../bootstrap'
import type { Bindings } from '../infrastructure/bindings'
import type { Owner, OwnerSession } from '../../modules/identity/application/owner'

export interface HttpEnv {
  Bindings: Bindings
  Variables: { services: Services; owner: Owner; session: OwnerSession }
}
