param([string]$Base = "http://localhost:3055/api/v1")
$ErrorActionPreference = "Stop"
function Call($m, $p, $b = $null, $h = @{}, $sess = $null) {
  $args = @{ Method = $m; Uri = "$Base$p"; Headers = $h; ContentType = "application/json"; UseBasicParsing = $true }
  if ($b) { $args.Body = ($b | ConvertTo-Json -Depth 8) }
  if ($sess) { $args.WebSession = $sess }
  try { $r = Invoke-WebRequest @args; return @{ ok = $true; code = [int]$r.StatusCode; body = ($r.Content | ConvertFrom-Json) } }
  catch { $resp = $_.Exception.Response; $code = if ($resp) { [int]$resp.StatusCode } else { 0 }; return @{ ok = $false; code = $code; body = $_.ErrorDetails.Message } }
}
function Show($name, $r) { Write-Host ("{0,-34} {1} {2}" -f $name, $r.code, $(if ($r.ok) { "OK" } else { $r.body })) }

Show "health" (Call GET "/health")
$g = Call POST "/auth/guest" @{ language = "en" }
Show "guest" $g
$H = @{ Authorization = "Bearer " + $g.body.accessToken }
$otp = Call POST "/auth/otp/request" @{ phone = "9876543210" }
Show "otp/request" $otp
$v = Call POST "/auth/otp/verify" @{ phone = "9876543210"; code = "123456" }
Show "otp/verify" $v
$H = @{ Authorization = "Bearer " + $v.body.accessToken }
Show "me" (Call GET "/me" $null $H)
Show "me patch" (Call PATCH "/me" @{ name = "Test Reader"; locationId = "loc-bestavaripeta" } $H)
$feed = Call GET "/feed?page=1" $null $H
Show "feed" $feed
Write-Host ("  feed items: " + $feed.body.items.Count + " first type: " + $feed.body.items[0].type)
$sid = ($feed.body.items | Where-Object { $_.type -eq "story" } | Select-Object -First 1).story.id
Show "story" (Call GET "/stories/$sid" $null $H)
Show "like" (Call POST "/stories/$sid/like" $null $H)
Show "save" (Call POST "/stories/$sid/save" $null $H)
Show "view 5s" (Call POST "/stories/$sid/view" @{ seconds = 5 } $H)
Show "view again" (Call POST "/stories/$sid/view" @{ seconds = 5 } $H)
Show "report" (Call POST "/stories/$sid/report" @{ reason = "spam" } $H)
Show "me/saved" (Call GET "/me/saved" $null $H)
Show "me/liked" (Call GET "/me/liked" $null $H)
Show "me/history" (Call GET "/me/history" $null $H)
Show "discover" (Call GET "/discover" $null $H)
Show "categories" (Call GET "/categories")
Show "locations" (Call GET "/locations")
Show "locations child" (Call GET "/locations?parentId=loc-ap")
Show "search" (Call GET "/search?q=power&language=en" $null $H)
Show "notifications" (Call GET "/notifications" $null $H)
Show "grievance" (Call POST "/grievances" @{ message = "App is slow" } $H)
Show "my-area" (Call GET "/my-area?locationId=loc-bestavaripeta" $null $H)
Show "fact-check" (Call POST "/fact-check" @{ claim = "Power cuts all week in Prakasam" } $H)
Show "audio-brief" (Call GET "/audio-brief?language=en" $null $H)
Show "contributor/apply" (Call POST "/contributor/apply" @{ fullName = "Test Reader"; city = "Ongole"; languages = @("te", "en") } $H)
Show "contributor/application" (Call GET "/contributor/application" $null $H)
Show "contributor/summary (403 ok)" (Call GET "/contributor/summary" $null $H)

# staff
$sess = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$l = Call POST "/auth/login" @{ identifier = "admin@infacts.in"; password = "Infacts@Admin1" } $null @{} $sess
Show "login" $l
$AH = @{ Authorization = "Bearer " + $l.body.accessToken }
Show "admin stats" (Call GET "/admin/stats" $null $AH)
Show "admin stories" (Call GET "/admin/stories" $null $AH)
Show "admin cookie stats" (Call GET "/admin/stats" $null @{} $sess)
$app = (Call GET "/admin/applications?status=UNDER_REVIEW" $null $AH).body.items[0]
Show "approve app" (Call PATCH "/admin/applications/$($app.id)" @{ action = "approve" } $AH)
Show "contributor/summary" (Call GET "/contributor/summary" $null $H)
Show "duty" (Call POST "/contributor/duty" @{ onDuty = $true } $H)
$cs = Call POST "/contributor/stories" @{ headline = "Road repair begins on NH16 stretch"; body = "Work on a 4km stretch near Ongole started Monday. Officials expect completion in three weeks." } $H
Show "contributor story" $cs
$nid = $cs.body.story.id
$longBody = (1..70 | ForEach-Object { "word$_" }) -join " "
Show "contributor 70 words (422)" (Call POST "/contributor/stories" @{ headline = "x"; body = $longBody } $H)
Show "desk post" (Call POST "/contributor/stories/$nid/desk" @{ body = "Photos coming" } $H)
Show "admin desk reply" (Call POST "/admin/stories/$nid/desk" @{ body = "Thanks - please add source" } $AH)
Show "publish" (Call PATCH "/admin/stories/$nid" @{ action = "publish" } $AH)
$r1 = Call GET "/feed" $null @{}
Write-Host ("  anon feed items: " + $r1.body.items.Count)
$viewer = Call POST "/auth/guest" @{}
$VH = @{ Authorization = "Bearer " + $viewer.body.accessToken }
Show "view by guest" (Call POST "/stories/$nid/view" @{ seconds = 4 } $VH)
Show "contributor earnings" (Call GET "/contributor/earnings" $null $H)
Show "payout profile put" (Call PUT "/contributor/payout-profile" @{ upiId = "test@upi"; pan = "ABCDE1234F" } $H)
Show "tasks create" (Call POST "/admin/r/tasks" @{ title = "Cover mandi"; payHintInr = 150; locationId = "loc-bestavaripeta" } $AH)
$t = (Call GET "/contributor/tasks" $null $H).body.items[0]
Show "task claim" (Call POST "/contributor/tasks/$($t.id)/claim" $null $H)
Show "tasks mine" (Call GET "/contributor/tasks?mine=1" $null $H)
Show "admin settings" (Call GET "/admin/settings" $null $AH)
Show "set adEvery 2" (Call PUT "/admin/settings" @{ key = "ads.oneAdEveryNCards"; value = 2 } $AH)
$adv = Call POST "/admin/r/advertisers" @{ name = "Sri Sai Traders" } $AH
Show "advertiser" $adv
$camp = Call POST "/admin/r/campaigns" @{ advertiserId = $adv.body.item.id; name = "Diwali sale"; headline = "50% off"; body = "Shop now"; status = "LIVE"; format = "SPONSORED_CARD" } $AH
Show "campaign" $camp
$f2 = Call GET "/feed" $null $H
Write-Host ("  feed types: " + (($f2.body.items | ForEach-Object { $_.type[0] }) -join ""))
Show "roles" (Call GET "/admin/roles" $null $AH)
Show "staff" (Call GET "/admin/staff" $null $AH)
Show "payouts" (Call GET "/admin/payouts" $null $AH)
Show "analytics" (Call GET "/admin/analytics" $null $AH)
Show "refresh" (Call POST "/auth/refresh" @{ refreshToken = $v.body.refreshToken })
Show "r/locations" (Call GET "/admin/r/locations" $null $AH)
Show "unauth admin (401)" (Call GET "/admin/stats")
