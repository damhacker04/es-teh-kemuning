export interface Owner {
  id: string
  displayName: string
  role: 'owner'
}

export interface OwnerDirectory {
  activeOwner(subject: string): Promise<Owner | null>
}

export interface IdentityProvider {
  subject(request: Request): Promise<string | null>
  authenticatedAt?(): number | undefined
}

export async function authenticateOwner(
  request: Request,
  identity: IdentityProvider,
  directory: OwnerDirectory,
) {
  const subject = await identity.subject(request)
  if (!subject) return { kind: 'unauthenticated' } as const
  const owner = await directory.activeOwner(subject)
  return owner ? ({ kind: 'authorized', owner } as const) : ({ kind: 'forbidden' } as const)
}
