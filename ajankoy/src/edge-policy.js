const DEFAULT_CAPABILITIES = new Set(['health.read','workspace.list','workspace.file.read','task.result.write']);
export function authorizeEdgeAction({action, granted = [], ownerApproved = false}) {
  if (!DEFAULT_CAPABILITIES.has(action)) return {allowed:false,reason:'not_allowlisted'};
  if (!granted.includes(action)) return {allowed:false,reason:'permission_not_granted'};
  if (['workspace.file.read','task.result.write'].includes(action) && !ownerApproved)
    return {allowed:false,reason:'owner_approval_required'};
  return {allowed:true,reason:'allowed'};
}
