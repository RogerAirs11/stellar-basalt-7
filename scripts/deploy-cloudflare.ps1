param(
  [switch]$ImportLocalSqlite,
  [switch]$ReplaceRemoteRegistry,
  [string]$Sqlite
)
$ErrorActionPreference = 'Stop'
throw 'Direct deployment is disabled. Bulk production replacement is disabled. Use the protected exact-candidate workflow; migrations require separate approval.'
