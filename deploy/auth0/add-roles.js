// Auth0 runs this Action at every login and every renewal. It copies the roles from the user's app_metadata, which only
// admins of the tenant can change, into the id token, where Fishtank reads them
exports.onExecutePostLogin = async (event, api) => {
  const roles = event.user.app_metadata.roles
  api.idToken.setCustomClaim('https://github.com/haonan62/fishtank_api/roles', Array.isArray(roles) ? roles : [])
}
