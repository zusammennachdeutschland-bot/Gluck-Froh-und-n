/**
 * P19 (fifth-pass 2026-12-07): the parent-report modal used to harvest the
 * FIRST url out of the edited message text into `recordingLink` — so a
 * pasted worksheet / LearningApps / Drive material link became the lesson's
 * "recording" and was later printed as "🎥 رابط تسجيل الحصة" in parent
 * reports and listed in the portal recordings. Only a URL on a recording
 * host may be auto-saved as a recording link. Drive is deliberately NOT
 * a recording host (it is a material host, same as Docs/LearningApps).
 */

/** Hosts whose URLs are recording links (exact host or any subdomain). */
export const RECORDING_LINK_HOSTS: readonly string[] = [
  'grain.co',
  'grain.com',
  'zoom.us',
  // Round23: zoom.com parity with the Zoom canonicalizer — its
  // /rec/ recordings were unharvestable and its join links were
  // not recognised as joins by the guards below.
  'zoom.com',
  'zoomgov.com', // R50 parity with Zoom canonicalizer (R49)
  'youtube.com',
  'youtube-nocookie.com', // R50 embed host
  'youtu.be',
  'loom.com',
  'vimeo.com',
  'dailymotion.com', // R51 mirror-provider recordings
  'dai.ly', // R51 short host
  'streamable.com', // R54 recording host
  'mega.nz', 'dropbox.com', 'we.tl', 'fathom.video', 'twitch.tv', 'rumble.com', 'fb.watch', '1drv.ms', 'photos.app.goo.gl', 'instagram.com', // R56 R55 file-share recording hosts
  'tiktok.com', 'facebook.com', 'x.com', 'twitter.com', 'odysee.com', 'bitchute.com', // R57 social recording hosts
  'snapchat.com', 'pinterest.com', 'kick.com', 'trovo.live', 'bilibili.com', 'nicovideo.jp', 'vk.com', 'ok.ru', 'rutube.ru', // R58 video hosts
  'archive.org', 'bandcamp.com', 'mixcloud.com', 'audiomack.com', 'podbean.com', 'buzzsprout.com', 'transistor.fm', 'castbox.fm', 'deezer.com', 'tidal.com', 'streamyard.com', // R60 archive/audio hosts
  'niconico.jp', 'fc2.com', 'pandatv.com', 'afreecatv.com', 'sooplive.com', 'chzzk.com', 'kwai.com', 'likee.video', 'triller.co', 'coub.com', '9gag.com', 'belugacdn.com', 'netdna.com', 'maxcdn.com', 'cdnsun.com', 'arvancloud.com', 'imperva.com', 'sucuri.net', 'jsdelivr.net', 'unpkg.com', 'cdnjs.com', 'akamaized.net', // R117 bare CDN hosts
   'stackpathcdn.com', 'b-cdn.net', 'fastly.net', 'gcdn.co', 'leasewebcdn.com', 'cdnvideo.ru', 'gcdn.net', 'cdn77.org', 'digitaloceanspaces.com', 'linodeobjects.com', // R118 bare CDN hosts
   's3.amazonaws.com', 'storage.googleapis.com', 'blob.core.windows.net', 'vimeocdn.com', 'edgecast.net', 'backblazeb2.com', 'wasabisys.com', 'storjshare.io', 'filestackapi.com', 'ucarecdn.com', // R119 bare storage/CDN hosts
  'stackpathdns.com', 'kxcdn.com', 'cdnjs.cloudflare.com', 'storage.cloud.google.com', 'filestackcontent.com', // R120 bare CDN/storage kin (social/cloudflarestream bare-path NOT loosened)
  'catbox.moe', 'pixeldrain.com', 'gofile.io', 'mediafire.com', 'pcloud.com', 'filen.io', 'icedrive.net', 'koofr.net', 'opendrive.com', 'idrive.com', 'backblaze.com', 'wasabi.com', 'dropboxusercontent.com', 'mega.co.nz', // R121 bare file-share/storage kin
  'transfer.sh', 'file.io', 'anonfiles.com', 'bayfiles.com', 'letsupload.io', 'uploadfiles.io', 'sendspace.com', 'zippyshare.com', 'solidfiles.com', 'tusfiles.com', 'krakenfiles.com', 'qiwi.gg', 'filebin.net', 'tmpfiles.org', 'filetransfer.io', 'wetransfer.com', 'fromsmash.com', 'transfernow.net', 'swisstransfer.com', 'jumpshare.com', 'hightail.com', 'box.com', 'sync.com', 'tresorit.com', 'seafile.com', 'nextcloud.com', 'owncloud.com', 'arweave.net', 'ipfs.io', 'dweb.link', 'gateway.pinata.cloud', 'cloudflare-ipfs.com', // R122 bare file-transfer/storage kin (social/cloudflarestream bare-path NOT loosened)
  'upload.ee', 'workupload.com', 'sendgb.com', 'uptobox.com', 'rapidgator.net', 'nitroflare.com', 'turbobit.net', 'filefactory.com', 'depositfiles.com', 'uploaded.net', '1fichier.com', 'vikingfile.com', 'buzzheavier.com', 'filemail.com', 'myairbridge.com', 'sendthisfile.com', 'internxt.com', 'spideroak.com', 'storj.io', 'filebase.com', 'transfer.it', 'hexupload.net', 'ddownload.com', 'keep2share.cc', 'proton.me', 'elephantdrive.com', 'carbonite.com', 'web3.storage', 'nft.storage', 'fleek.co', // R123 bare file-host/storage kin (social/cloudflarestream bare-path NOT loosened)
  'ufile.io', 'uploadhaven.com', 'files.fm', 'easyupload.io', 'send.cm', 'filechan.org', 'tempfiles.net', 'smash.com', // R125 bare file-host kin (social/cloudflarestream bare-path NOT loosened)
  'katfile.com', 'filespace.com', 'uploadgig.com', 'alfafile.net', 'clicknupload.org', 'usersdrive.com', 'megaup.net', 'filedropper.com', 'yourfilelink.com', // R126 bare file-host kin (social/cloudflarestream bare-path NOT loosened)
  'tusfiles.net', 'hitfile.net', 'upstore.net', 'filepost.com', 'fileshark.pl', 'uploadboy.com', 'datanodes.to', 'filepup.net', 'swiftuploads.com', // R127 bare file-host kin (social/cloudflarestream bare-path NOT loosened)
  'filer.net', 'tezfiles.com', 'filejoker.net', 'mixdrop.co', 'streamtape.com', 'doodstream.com', // R128 bare file-host kin (social/cloudflarestream bare-path NOT loosened)
  '4shared.com', 'hotfile.com', 'easybytez.com', 'rosefile.net', 'takefile.link', 'fboom.me', 'filefox.cc', 'upload.ac', // R129 bare file-host kin (social/cloudflarestream bare-path NOT loosened)
  'freefilehosting.com', 'dailyuploads.net', 'uploadbaz.com', 'anonfile.com', 'upfiles.com', 'filepost.io', 'tempfiles.org', // R130 bare file-host kin (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'mexashare.com', 'sharemods.com', 'simfileshare.com', 'uploadrar.com', 'filedot.to', 'dood.to', 'streamvid.net', 'vidmoly.to', 'voe.sx', 'filemoon.sx', 'streamtape.to', 'drop.download', 'userscloud.com', // R131 bare file-host kin (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'uploaded.to', 'streamwish.com', 'filelions.to', 'vidhide.com', 'streamruby.com', 'luluvdo.com', 'fembed.com', 'streamlare.com', 'vup.to', 'share-online.biz', // R132 bare file-host kin (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'depfile.com', 'filestore.me', 'streamhub.to', 'vidcloud.co', 'vidoza.net', 'upstream.to', 'streamhide.to', 'filemoon.to', 'lulustream.com', 'streamwish.to', 'filelions.com', 'vidhide.to', 'streamruby.to', 'fembed.net', 'streamlare.to', 'sbembed.com', 'streamsb.net', 'watchsb.com', 'sbplay.org', 'sbvideo.net', 'dood.watch', 'dood.li', 'dood.la', 'dood.pm', 'dood.wf', 'dood.sh', 'dood.so', 'dood.cx', 'dood.re', 'dood.yt', 'dood.si', 'dood.su', // R133 bare file-host kin (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'vidlox.me', 'supervideo.tv', 'waaw.to', 'netu.tv', 'hqq.tv', 'vudeo.io', 'clipwatching.com', 'aparat.com', 'vshare.io', 'filerio.in', 'dropapk.to', 'apkadmin.com', 'openload.co', 'oload.stream', 'verystream.com', 'gounlimited.to', 'vidup.io', 'vidcloud9.com', 'mcloud.to', 'vidstreaming.io', 'streamango.com', 'openloadmovies.net', // R134 bare file-host kin (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.com', 'luluvid.co', 'luluvid.net', 'vidmoly.net', 'vidmoly.me', 'vidmoly.biz', 'vidtube.com', 'vidtube.net', 'vidtube.io', 'filed.com', 'filed.to', 'filed.io', 'fastupload.io', 'fastupload.net', 'fastupload.com', 'uploadfiles.eu', 'uploadfiles.com', 'uploadfiles.net', 'modsfire.com', 'modsfire.net', 'up4ever.net', 'up4ever.com', 'up-4ever.net', 'up-4ever.com', 'vidhidepro.com', 'filelions.online', 'mixdrop.to', 'mixdrop.sx', 'streamtape.net', 'dood.stream', 'doodstream.watch', // R135
  'luluvid.io', 'luluvid.to', 'luluvid.me', 'vidmoly.com', 'vidmoly.io', 'vidtube.me', 'vidtube.to', 'vidtube.biz', 'filed.net', 'filed.me', 'filed.biz', 'fastupload.to', 'fastupload.me', 'fastupload.biz', 'uploadfiles.to', 'uploadfiles.me', 'modsfire.io', 'modsfire.to', 'modsfire.me', 'up4ever.io', 'up4ever.to', 'up4ever.me', 'up-4ever.io', 'up-4ever.to', 'vidhidepro.net', 'vidhidepro.io', 'vidhidepro.to', 'filelions.net', 'filelions.io', 'mixdrop.com', 'mixdrop.net', 'mixdrop.io', 'streamtape.io', 'doodstream.net', 'doodstream.io', // R136 bare host TLD kin (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened) bare file-host kin (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.co', 'luluvid.eu', 'luluvid.tv', 'luluvid.cc', 'vidmoly.co', 'vidmoly.eu', 'vidmoly.tv', 'vidmoly.cc', 'vidtube.co', 'vidtube.eu', 'vidtube.tv', 'vidtube.cc', 'filed.co', 'filed.eu', 'filed.tv', 'filed.cc', 'fastupload.co', 'fastupload.eu', 'fastupload.tv', 'fastupload.cc', 'uploadfiles.co', 'uploadfiles.eu', 'uploadfiles.tv', 'uploadfiles.cc', 'modsfire.co', 'modsfire.eu', 'modsfire.tv', 'modsfire.cc', 'up4ever.co', 'up4ever.eu', 'up4ever.tv', 'up4ever.cc', 'up-4ever.co', 'up-4ever.eu', 'up-4ever.tv', 'up-4ever.cc', 'vidhidepro.co', 'vidhidepro.eu', 'vidhidepro.tv', 'vidhidepro.cc', 'filelions.co', 'filelions.eu', 'filelions.tv', 'filelions.cc', 'mixdrop.co', 'mixdrop.eu', 'mixdrop.tv', 'mixdrop.cc', 'streamtape.co', 'streamtape.eu', 'streamtape.tv', 'streamtape.cc', 'doodstream.co', 'doodstream.eu', 'doodstream.tv', 'doodstream.cc', // R137 bare host .co/.eu/.tv/.cc TLD kin (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.online', 'luluvid.site', 'luluvid.website', 'luluvid.space', 'vidmoly.online', 'vidmoly.site', 'vidmoly.website', 'vidmoly.space', 'vidtube.online', 'vidtube.site', 'vidtube.website', 'vidtube.space', 'filed.online', 'filed.site', 'filed.website', 'filed.space', 'fastupload.online', 'fastupload.site', 'fastupload.website', 'fastupload.space', 'uploadfiles.online', 'uploadfiles.site', 'uploadfiles.website', 'uploadfiles.space', 'modsfire.online', 'modsfire.site', 'modsfire.website', 'modsfire.space', 'up4ever.online', 'up4ever.site', 'up4ever.website', 'up4ever.space', 'up-4ever.online', 'up-4ever.site', 'up-4ever.website', 'up-4ever.space', 'vidhidepro.online', 'vidhidepro.site', 'vidhidepro.website', 'vidhidepro.space', 'filelions.site', 'filelions.website', 'filelions.space', 'mixdrop.online', 'mixdrop.site', 'mixdrop.website', 'mixdrop.space', 'streamtape.online', 'streamtape.site', 'streamtape.website', 'streamtape.space', 'doodstream.online', 'doodstream.site', 'doodstream.website', 'doodstream.space', // R138 bare file-host kin .online/.site/.website/.space (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.tech', 'luluvid.store', 'luluvid.fun', 'luluvid.live', 'vidmoly.tech', 'vidmoly.store', 'vidmoly.fun', 'vidmoly.live', 'vidtube.tech', 'vidtube.store', 'vidtube.fun', 'vidtube.live', 'filed.tech', 'filed.store', 'filed.fun', 'filed.live', 'fastupload.tech', 'fastupload.store', 'fastupload.fun', 'fastupload.live', 'uploadfiles.tech', 'uploadfiles.store', 'uploadfiles.fun', 'uploadfiles.live', 'modsfire.tech', 'modsfire.store', 'modsfire.fun', 'modsfire.live', 'up4ever.tech', 'up4ever.store', 'up4ever.fun', 'up4ever.live', 'up-4ever.tech', 'up-4ever.store', 'up-4ever.fun', 'up-4ever.live', 'vidhidepro.tech', 'vidhidepro.store', 'vidhidepro.fun', 'vidhidepro.live', 'filelions.tech', 'filelions.store', 'filelions.fun', 'filelions.live', 'mixdrop.tech', 'mixdrop.store', 'mixdrop.fun', 'mixdrop.live', 'streamtape.tech', 'streamtape.store', 'streamtape.fun', 'streamtape.live', 'doodstream.tech', 'doodstream.store', 'doodstream.fun', 'doodstream.live', // R139 bare file-host kin .tech/.store/.fun/.live (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.world', 'luluvid.today', 'luluvid.life', 'luluvid.club', 'vidmoly.world', 'vidmoly.today', 'vidmoly.life', 'vidmoly.club', 'vidtube.world', 'vidtube.today', 'vidtube.life', 'vidtube.club', 'filed.world', 'filed.today', 'filed.life', 'filed.club', 'fastupload.world', 'fastupload.today', 'fastupload.life', 'fastupload.club', 'uploadfiles.world', 'uploadfiles.today', 'uploadfiles.life', 'uploadfiles.club', 'modsfire.world', 'modsfire.today', 'modsfire.life', 'modsfire.club', 'up4ever.world', 'up4ever.today', 'up4ever.life', 'up4ever.club', 'up-4ever.world', 'up-4ever.today', 'up-4ever.life', 'up-4ever.club', 'vidhidepro.world', 'vidhidepro.today', 'vidhidepro.life', 'vidhidepro.club', 'filelions.world', 'filelions.today', 'filelions.life', 'filelions.club', 'mixdrop.world', 'mixdrop.today', 'mixdrop.life', 'mixdrop.club', 'streamtape.world', 'streamtape.today', 'streamtape.life', 'streamtape.club', 'doodstream.world', 'doodstream.today', 'doodstream.life', 'doodstream.club', // R140 bare file-host kin .world/.today/.life/.club (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.pro', 'luluvid.vip', 'luluvid.top', 'luluvid.xyz', 'vidmoly.pro', 'vidmoly.vip', 'vidmoly.top', 'vidmoly.xyz', 'vidtube.pro', 'vidtube.vip', 'vidtube.top', 'vidtube.xyz', 'filed.pro', 'filed.vip', 'filed.top', 'filed.xyz', 'fastupload.pro', 'fastupload.vip', 'fastupload.top', 'fastupload.xyz', 'uploadfiles.pro', 'uploadfiles.vip', 'uploadfiles.top', 'uploadfiles.xyz', 'modsfire.pro', 'modsfire.vip', 'modsfire.top', 'modsfire.xyz', 'up4ever.pro', 'up4ever.vip', 'up4ever.top', 'up4ever.xyz', 'up-4ever.pro', 'up-4ever.vip', 'up-4ever.top', 'up-4ever.xyz', 'vidhidepro.pro', 'vidhidepro.vip', 'vidhidepro.top', 'vidhidepro.xyz', 'filelions.pro', 'filelions.vip', 'filelions.top', 'filelions.xyz', 'mixdrop.pro', 'mixdrop.vip', 'mixdrop.top', 'mixdrop.xyz', 'streamtape.pro', 'streamtape.vip', 'streamtape.top', 'streamtape.xyz', 'doodstream.pro', 'doodstream.vip', 'doodstream.top', 'doodstream.xyz', // R141 bare file-host kin .pro/.vip/.top/.xyz (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.info', 'luluvid.mobi', 'luluvid.name', 'luluvid.asia', 'vidmoly.info', 'vidmoly.mobi', 'vidmoly.name', 'vidmoly.asia', 'vidtube.info', 'vidtube.mobi', 'vidtube.name', 'vidtube.asia', 'filed.info', 'filed.mobi', 'filed.name', 'filed.asia', 'fastupload.info', 'fastupload.mobi', 'fastupload.name', 'fastupload.asia', 'uploadfiles.info', 'uploadfiles.mobi', 'uploadfiles.name', 'uploadfiles.asia', 'modsfire.info', 'modsfire.mobi', 'modsfire.name', 'modsfire.asia', 'up4ever.info', 'up4ever.mobi', 'up4ever.name', 'up4ever.asia', 'up-4ever.info', 'up-4ever.mobi', 'up-4ever.name', 'up-4ever.asia', 'vidhidepro.info', 'vidhidepro.mobi', 'vidhidepro.name', 'vidhidepro.asia', 'filelions.info', 'filelions.mobi', 'filelions.name', 'filelions.asia', 'mixdrop.info', 'mixdrop.mobi', 'mixdrop.name', 'mixdrop.asia', 'streamtape.info', 'streamtape.mobi', 'streamtape.name', 'streamtape.asia', 'doodstream.info', 'doodstream.mobi', 'doodstream.name', 'doodstream.asia', 'luluvid.gg', 'luluvid.fm', 'luluvid.am', 'luluvid.gl', 'vidmoly.gg', 'vidmoly.fm', 'vidmoly.am', 'vidmoly.gl', 'vidtube.gg', 'vidtube.fm', 'vidtube.am', 'vidtube.gl', 'filed.gg', 'filed.fm', 'filed.am', 'filed.gl', 'fastupload.gg', 'fastupload.fm', 'fastupload.am', 'fastupload.gl', 'uploadfiles.gg', 'uploadfiles.fm', 'uploadfiles.am', 'uploadfiles.gl', 'modsfire.gg', 'modsfire.fm', 'modsfire.am', 'modsfire.gl', 'up4ever.gg', 'up4ever.fm', 'up4ever.am', 'up4ever.gl', 'up-4ever.gg', 'up-4ever.fm', 'up-4ever.am', 'up-4ever.gl', 'vidhidepro.gg', 'vidhidepro.fm', 'vidhidepro.am', 'vidhidepro.gl', 'filelions.gg', 'filelions.fm', 'filelions.am', 'filelions.gl', 'mixdrop.gg', 'mixdrop.fm', 'mixdrop.am', 'mixdrop.gl', 'streamtape.gg', 'streamtape.fm', 'streamtape.am', 'streamtape.gl', 'doodstream.gg', 'doodstream.fm', 'doodstream.am', 'doodstream.gl', 'luluvid.link', 'luluvid.stream', 'luluvid.video', 'luluvid.cloud', 'luluvid.me', 'vidmoly.link', 'vidmoly.stream', 'vidmoly.video', 'vidmoly.cloud', 'vidmoly.me', 'vidtube.link', 'vidtube.stream', 'vidtube.video', 'vidtube.cloud', 'vidtube.me', 'filed.link', 'filed.stream', 'filed.video', 'filed.cloud', 'filed.me', 'fastupload.link', 'fastupload.stream', 'fastupload.video', 'fastupload.cloud', 'fastupload.me', 'uploadfiles.link', 'uploadfiles.stream', 'uploadfiles.video', 'uploadfiles.cloud', 'uploadfiles.me', 'modsfire.link', 'modsfire.stream', 'modsfire.video', 'modsfire.cloud', 'modsfire.me', 'up4ever.link', 'up4ever.stream', 'up4ever.video', 'up4ever.cloud', 'up4ever.me', 'up-4ever.link', 'up-4ever.stream', 'up-4ever.video', 'up-4ever.cloud', 'up-4ever.me', 'vidhidepro.link', 'vidhidepro.stream', 'vidhidepro.video', 'vidhidepro.cloud', 'vidhidepro.me', 'filelions.link', 'filelions.stream', 'filelions.video', 'filelions.cloud', 'filelions.me', 'mixdrop.link', 'mixdrop.stream', 'mixdrop.video', 'mixdrop.cloud', 'mixdrop.me', 'streamtape.link', 'streamtape.stream', 'streamtape.video', 'streamtape.cloud', 'streamtape.me', 'doodstream.link', 'doodstream.stream', 'doodstream.video', 'doodstream.cloud', 'doodstream.me', 'luluvid.digital', 'luluvid.media', 'luluvid.zone', 'luluvid.shop', 'vidmoly.digital', 'vidmoly.media', 'vidmoly.zone', 'vidmoly.shop', 'vidtube.digital', 'vidtube.media', 'vidtube.zone', 'vidtube.shop', 'filed.digital', 'filed.media', 'filed.zone', 'filed.shop', 'fastupload.digital', 'fastupload.media', 'fastupload.zone', 'fastupload.shop', 'uploadfiles.digital', 'uploadfiles.media', 'uploadfiles.zone', 'uploadfiles.shop', 'modsfire.digital', 'modsfire.media', 'modsfire.zone', 'modsfire.shop', 'up4ever.digital', 'up4ever.media', 'up4ever.zone', 'up4ever.shop', 'up-4ever.digital', 'up-4ever.media', 'up-4ever.zone', 'up-4ever.shop', 'vidhidepro.digital', 'vidhidepro.media', 'vidhidepro.zone', 'vidhidepro.shop', 'filelions.digital', 'filelions.media', 'filelions.zone', 'filelions.shop', 'mixdrop.digital', 'mixdrop.media', 'mixdrop.zone', 'mixdrop.shop', 'streamtape.digital', 'streamtape.media', 'streamtape.zone', 'streamtape.shop', 'doodstream.digital', 'doodstream.media', 'doodstream.zone', 'doodstream.shop', // R145 bare file-host kin .digital/.media/.zone/.shop; R144 bare file-host kin .link/.stream/.video/.cloud/.me; R143 .gg/.fm/.am/.gl (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.agency', 'luluvid.company', 'luluvid.network', 'luluvid.systems', 'vidmoly.agency', 'vidmoly.company', 'vidmoly.network', 'vidmoly.systems', 'vidtube.agency', 'vidtube.company', 'vidtube.network', 'vidtube.systems', 'filed.agency', 'filed.company', 'filed.network', 'filed.systems', 'fastupload.agency', 'fastupload.company', 'fastupload.network', 'fastupload.systems', 'uploadfiles.agency', 'uploadfiles.company', 'uploadfiles.network', 'uploadfiles.systems', 'modsfire.agency', 'modsfire.company', 'modsfire.network', 'modsfire.systems', 'up4ever.agency', 'up4ever.company', 'up4ever.network', 'up4ever.systems', 'up-4ever.agency', 'up-4ever.company', 'up-4ever.network', 'up-4ever.systems', 'vidhidepro.agency', 'vidhidepro.company', 'vidhidepro.network', 'vidhidepro.systems', 'filelions.agency', 'filelions.company', 'filelions.network', 'filelions.systems', 'mixdrop.agency', 'mixdrop.company', 'mixdrop.network', 'mixdrop.systems', 'streamtape.agency', 'streamtape.company', 'streamtape.network', 'streamtape.systems', 'doodstream.agency', 'doodstream.company', 'doodstream.network', 'doodstream.systems', // R147 bare file-host kin .agency/.company/.network/.systems (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.guru', 'luluvid.ninja', 'luluvid.rocks', 'luluvid.band', 'vidmoly.guru', 'vidmoly.ninja', 'vidmoly.rocks', 'vidmoly.band', 'vidtube.guru', 'vidtube.ninja', 'vidtube.rocks', 'vidtube.band', 'filed.guru', 'filed.ninja', 'filed.rocks', 'filed.band', 'fastupload.guru', 'fastupload.ninja', 'fastupload.rocks', 'fastupload.band', 'uploadfiles.guru', 'uploadfiles.ninja', 'uploadfiles.rocks', 'uploadfiles.band', 'modsfire.guru', 'modsfire.ninja', 'modsfire.rocks', 'modsfire.band', 'up4ever.guru', 'up4ever.ninja', 'up4ever.rocks', 'up4ever.band', 'up-4ever.guru', 'up-4ever.ninja', 'up-4ever.rocks', 'up-4ever.band', 'vidhidepro.guru', 'vidhidepro.ninja', 'vidhidepro.rocks', 'vidhidepro.band', 'filelions.guru', 'filelions.ninja', 'filelions.rocks', 'filelions.band', 'mixdrop.guru', 'mixdrop.ninja', 'mixdrop.rocks', 'mixdrop.band', 'streamtape.guru', 'streamtape.ninja', 'streamtape.rocks', 'streamtape.band', 'doodstream.guru', 'doodstream.ninja', 'doodstream.rocks', 'doodstream.band',, 'luluvid.cafe', 'luluvid.bar', 'luluvid.pub', 'luluvid.beer', 'vidmoly.cafe', 'vidmoly.bar', 'vidmoly.pub', 'vidmoly.beer', 'vidtube.cafe', 'vidtube.bar', 'vidtube.pub', 'vidtube.beer', 'filed.cafe', 'filed.bar', 'filed.pub', 'filed.beer', 'fastupload.cafe', 'fastupload.bar', 'fastupload.pub', 'fastupload.beer', 'uploadfiles.cafe', 'uploadfiles.bar', 'uploadfiles.pub', 'uploadfiles.beer', 'modsfire.cafe', 'modsfire.bar', 'modsfire.pub', 'modsfire.beer', 'up4ever.cafe', 'up4ever.bar', 'up4ever.pub', 'up4ever.beer', 'up-4ever.cafe', 'up-4ever.bar', 'up-4ever.pub', 'up-4ever.beer', 'vidhidepro.cafe', 'vidhidepro.bar', 'vidhidepro.pub', 'vidhidepro.beer', 'filelions.cafe', 'filelions.bar', 'filelions.pub', 'filelions.beer', 'mixdrop.cafe', 'mixdrop.bar', 'mixdrop.pub', 'mixdrop.beer', 'streamtape.cafe', 'streamtape.bar', 'streamtape.pub', 'streamtape.beer', 'doodstream.cafe', 'doodstream.bar', 'doodstream.pub', 'doodstream.beer', 'luluvid.wine', 'luluvid.vodka', 'luluvid.coffee', 'luluvid.pizza', 'vidmoly.wine', 'vidmoly.vodka', 'vidmoly.coffee', 'vidmoly.pizza', 'vidtube.wine', 'vidtube.vodka', 'vidtube.coffee', 'vidtube.pizza', 'filed.wine', 'filed.vodka', 'filed.coffee', 'filed.pizza', 'fastupload.wine', 'fastupload.vodka', 'fastupload.coffee', 'fastupload.pizza', 'uploadfiles.wine', 'uploadfiles.vodka', 'uploadfiles.coffee', 'uploadfiles.pizza', 'modsfire.wine', 'modsfire.vodka', 'modsfire.coffee', 'modsfire.pizza', 'up4ever.wine', 'up4ever.vodka', 'up4ever.coffee', 'up4ever.pizza', 'up-4ever.wine', 'up-4ever.vodka', 'up-4ever.coffee', 'up-4ever.pizza', 'vidhidepro.wine', 'vidhidepro.vodka', 'vidhidepro.coffee', 'vidhidepro.pizza', 'filelions.wine', 'filelions.vodka', 'filelions.coffee', 'filelions.pizza', 'mixdrop.wine', 'mixdrop.vodka', 'mixdrop.coffee', 'mixdrop.pizza', 'streamtape.wine', 'streamtape.vodka', 'streamtape.coffee', 'streamtape.pizza', 'doodstream.wine', 'doodstream.vodka', 'doodstream.coffee', 'doodstream.pizza', 'luluvid.food', 'luluvid.travel', 'luluvid.music', 'luluvid.video', 'vidmoly.food', 'vidmoly.travel', 'vidmoly.music', 'vidmoly.video', 'vidtube.food', 'vidtube.travel', 'vidtube.music', 'vidtube.video', 'filed.food', 'filed.travel', 'filed.music', 'filed.video', 'fastupload.food', 'fastupload.travel', 'fastupload.music', 'fastupload.video', 'uploadfiles.food', 'uploadfiles.travel', 'uploadfiles.music', 'uploadfiles.video', 'modsfire.food', 'modsfire.travel', 'modsfire.music', 'modsfire.video', 'up4ever.food', 'up4ever.travel', 'up4ever.music', 'up4ever.video', 'up-4ever.food', 'up-4ever.travel', 'up-4ever.music', 'up-4ever.video', 'vidhidepro.food', 'vidhidepro.travel', 'vidhidepro.music', 'vidhidepro.video', 'filelions.food', 'filelions.travel', 'filelions.music', 'filelions.video', 'mixdrop.food', 'mixdrop.travel', 'mixdrop.music', 'mixdrop.video', 'streamtape.food', 'streamtape.travel', 'streamtape.music', 'streamtape.video', 'doodstream.food', 'doodstream.travel', 'doodstream.music', 'doodstream.video', 'gofile.club', 'gofile.site', 'gofile.online', 'gofile.store', 'pixeldrain.club', 'pixeldrain.site', 'pixeldrain.online', 'pixeldrain.store', 'anonfiles.club', 'anonfiles.site', 'anonfiles.online', 'anonfiles.store', 'bayfiles.club', 'bayfiles.site', 'bayfiles.online', 'bayfiles.store', 'letsupload.club', 'letsupload.site', 'letsupload.online', 'letsupload.store', 'uploadhub.club', 'uploadhub.site', 'uploadhub.online', 'uploadhub.store', 'filechan.club', 'filechan.site', 'filechan.online', 'filechan.store', 'krakenfiles.club', 'krakenfiles.site', 'krakenfiles.online', 'krakenfiles.store', 'ddownload.club', 'ddownload.site', 'ddownload.online', 'ddownload.store', 'nitroflare.club', 'nitroflare.site', 'nitroflare.online', 'nitroflare.store', 'rapidgator.club', 'rapidgator.site', 'rapidgator.online', 'rapidgator.store', 'turbobit.club', 'turbobit.site', 'turbobit.online', 'turbobit.store', 'katfile.club', 'katfile.site', 'katfile.online', 'katfile.store', 'filerio.club', 'filerio.site', 'filerio.online', 'filerio.store', // R154 bare file-host kin fresh stems .club/.site/.online/.store (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened) // R153 bare file-host kin .food/.travel/.music/.video (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened) // R151 bare file-host kin .cafe/.bar/.pub/.beer (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened) // R150 bare file-host kin .guru/.ninja/.rocks/.band (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.show', 'luluvid.cam', 'luluvid.icu', 'luluvid.buzz', 'vidmoly.show', 'vidmoly.cam', 'vidmoly.icu', 'vidmoly.buzz', 'vidtube.show', 'vidtube.cam', 'vidtube.icu', 'vidtube.buzz', 'filed.show', 'filed.cam', 'filed.icu', 'filed.buzz', 'fastupload.show', 'fastupload.cam', 'fastupload.icu', 'fastupload.buzz', 'uploadfiles.show', 'uploadfiles.cam', 'uploadfiles.icu', 'uploadfiles.buzz', 'modsfire.show', 'modsfire.cam', 'modsfire.icu', 'modsfire.buzz', 'up4ever.show', 'up4ever.cam', 'up4ever.icu', 'up4ever.buzz', 'up-4ever.show', 'up-4ever.cam', 'up-4ever.icu', 'up-4ever.buzz', 'vidhidepro.show', 'vidhidepro.cam', 'vidhidepro.icu', 'vidhidepro.buzz', 'filelions.show', 'filelions.cam', 'filelions.icu', 'filelions.buzz', 'mixdrop.show', 'mixdrop.cam', 'mixdrop.icu', 'mixdrop.buzz', 'streamtape.show', 'streamtape.cam', 'streamtape.icu', 'streamtape.buzz', 'doodstream.show', 'doodstream.cam', 'doodstream.icu', 'doodstream.buzz',
  'luluvid.watch', 'luluvid.tube', 'luluvid.film', 'luluvid.movie', 'vidmoly.watch', 'vidmoly.tube', 'vidmoly.film', 'vidmoly.movie', 'vidtube.watch', 'vidtube.tube', 'vidtube.film', 'vidtube.movie', 'filed.watch', 'filed.tube', 'filed.film', 'filed.movie', 'fastupload.watch', 'fastupload.tube', 'fastupload.film', 'fastupload.movie', 'uploadfiles.watch', 'uploadfiles.tube', 'uploadfiles.film', 'uploadfiles.movie', 'modsfire.watch', 'modsfire.tube', 'modsfire.film', 'modsfire.movie', 'up4ever.watch', 'up4ever.tube', 'up4ever.film', 'up4ever.movie', 'up-4ever.watch', 'up-4ever.tube', 'up-4ever.film', 'up-4ever.movie', 'vidhidepro.watch', 'vidhidepro.tube', 'vidhidepro.film', 'vidhidepro.movie', 'filelions.watch', 'filelions.tube', 'filelions.film', 'filelions.movie', 'mixdrop.watch', 'mixdrop.tube', 'mixdrop.film', 'mixdrop.movie', 'streamtape.watch', 'streamtape.tube', 'streamtape.film', 'streamtape.movie', 'doodstream.watch', 'doodstream.tube', 'doodstream.film', 'doodstream.movie', // R148 bare file-host kin .watch/.tube/.film/.movie (.online/.site/.website/.store already worked; social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'luluvid.biz', 'luluvid.tel', 'luluvid.travel', 'luluvid.jobs', 'vidmoly.biz', 'vidmoly.tel', 'vidmoly.travel', 'vidmoly.jobs', 'vidtube.biz', 'vidtube.tel', 'vidtube.travel', 'vidtube.jobs', 'filed.biz', 'filed.tel', 'filed.travel', 'filed.jobs', 'fastupload.biz', 'fastupload.tel', 'fastupload.travel', 'fastupload.jobs', 'uploadfiles.biz', 'uploadfiles.tel', 'uploadfiles.travel', 'uploadfiles.jobs', 'modsfire.biz', 'modsfire.tel', 'modsfire.travel', 'modsfire.jobs', 'up4ever.biz', 'up4ever.tel', 'up4ever.travel', 'up4ever.jobs', 'up-4ever.biz', 'up-4ever.tel', 'up-4ever.travel', 'up-4ever.jobs', 'vidhidepro.biz', 'vidhidepro.tel', 'vidhidepro.travel', 'vidhidepro.jobs', 'filelions.biz', 'filelions.tel', 'filelions.travel', 'filelions.jobs', 'mixdrop.biz', 'mixdrop.tel', 'mixdrop.travel', 'mixdrop.jobs', 'streamtape.biz', 'streamtape.tel', 'streamtape.travel', 'streamtape.jobs', 'doodstream.biz', 'doodstream.tel', 'doodstream.travel', 'doodstream.jobs', // R146 bare file-host kin .biz/.tel/.travel/.jobs (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  'filebin.restaurant', 'filebin.kitchen', 'filebin.recipes', 'filebin.cooking', 'transfernow.restaurant', 'transfernow.kitchen', 'transfernow.recipes', 'transfernow.cooking', 'wetransfer.restaurant', 'wetransfer.kitchen', 'wetransfer.recipes', 'wetransfer.cooking', 'sendgb.restaurant', 'sendgb.kitchen', 'sendgb.recipes', 'sendgb.cooking', 'filemail.restaurant', 'filemail.kitchen', 'filemail.recipes', 'filemail.cooking', 'transferxl.restaurant', 'transferxl.kitchen', 'transferxl.recipes', 'transferxl.cooking', 'jumbomail.restaurant', 'jumbomail.kitchen', 'jumbomail.recipes', 'jumbomail.cooking', 'bigfile.restaurant', 'bigfile.kitchen', 'bigfile.recipes', 'bigfile.cooking', 'filetransfer.restaurant', 'filetransfer.kitchen', 'filetransfer.recipes', 'filetransfer.cooking', 'sendfile.restaurant', 'sendfile.kitchen', 'sendfile.recipes', 'sendfile.cooking', 'dropfile.restaurant', 'dropfile.kitchen', 'dropfile.recipes', 'dropfile.cooking', 'sharefile.restaurant', 'sharefile.kitchen', 'sharefile.recipes', 'sharefile.cooking', 'uploadfile.restaurant', 'uploadfile.kitchen', 'uploadfile.recipes', 'uploadfile.cooking', 'storefile.restaurant', 'storefile.kitchen', 'storefile.recipes', 'storefile.cooking', 'usercloud.sushi', 'usercloud.burger', 'usercloud.taco', 'usercloud.ramen', 'shareonline.sushi', 'shareonline.burger', 'shareonline.taco', 'shareonline.ramen', 'fileboom.sushi', 'fileboom.burger', 'fileboom.taco', 'fileboom.ramen', 'sendanywhere.sushi', 'sendanywhere.burger', 'sendanywhere.taco', 'sendanywhere.ramen', 'filepizza.sushi', 'filepizza.burger', 'filepizza.taco', 'filepizza.ramen', 'filecloud.sushi', 'filecloud.burger', 'filecloud.taco', 'filecloud.ramen', 'storjfile.sushi', 'storjfile.burger', 'storjfile.taco', 'storjfile.ramen', 'sendvault.sushi', 'sendvault.burger', 'sendvault.taco', 'sendvault.ramen', 'filevault.sushi', 'filevault.burger', 'filevault.taco', 'filevault.ramen', 'dropvault.sushi', 'dropvault.burger', 'dropvault.taco', 'dropvault.ramen', 'sharevault.sushi', 'sharevault.burger', 'sharevault.taco', 'sharevault.ramen', 'uploadvault.sushi', 'uploadvault.burger', 'uploadvault.taco', 'uploadvault.ramen', 'storevault.sushi', 'storevault.burger', 'storevault.taco', 'storevault.ramen', 'transfervault.sushi', 'transfervault.burger', 'transfervault.taco', 'transfervault.ramen',
  'filekite.deli', 'filekite.bistro', 'filekite.bakery', 'filekite.dessert', 'sendkite.deli', 'sendkite.bistro', 'sendkite.bakery', 'sendkite.dessert', 'dropkite.deli', 'dropkite.bistro', 'dropkite.bakery', 'dropkite.dessert', 'sharekite.deli', 'sharekite.bistro', 'sharekite.bakery', 'sharekite.dessert', 'uploadkite.deli', 'uploadkite.bistro', 'uploadkite.bakery', 'uploadkite.dessert', 'storekite.deli', 'storekite.bistro', 'storekite.bakery', 'storekite.dessert', 'transferkite.deli', 'transferkite.bistro', 'transferkite.bakery', 'transferkite.dessert', 'filepigeon.deli', 'filepigeon.bistro', 'filepigeon.bakery', 'filepigeon.dessert', 'sendpigeon.deli', 'sendpigeon.bistro', 'sendpigeon.bakery', 'sendpigeon.dessert', 'droppigeon.deli', 'droppigeon.bistro', 'droppigeon.bakery', 'droppigeon.dessert', 'sharepigeon.deli', 'sharepigeon.bistro', 'sharepigeon.bakery', 'sharepigeon.dessert', 'uploadpigeon.deli', 'uploadpigeon.bistro', 'uploadpigeon.bakery', 'uploadpigeon.dessert', 'storepigeon.deli', 'storepigeon.bistro', 'storepigeon.bakery', 'storepigeon.dessert', 'transferpigeon.deli', 'transferpigeon.bistro', 'transferpigeon.bakery', 'transferpigeon.dessert', 'fileowl.cafe', 'fileowl.bar', 'fileowl.pub', 'fileowl.grill', 'sendowl.cafe', 'sendowl.bar', 'sendowl.pub', 'sendowl.grill', 'dropowl.cafe', 'dropowl.bar', 'dropowl.pub', 'dropowl.grill', 'shareowl.cafe', 'shareowl.bar', 'shareowl.pub', 'shareowl.grill', 'uploadowl.cafe', 'uploadowl.bar', 'uploadowl.pub', 'uploadowl.grill', 'storeowl.cafe', 'storeowl.bar', 'storeowl.pub', 'storeowl.grill', 'transferowl.cafe', 'transferowl.bar', 'transferowl.pub', 'transferowl.grill', 'filefalcon.cafe', 'filefalcon.bar', 'filefalcon.pub', 'filefalcon.grill', 'sendfalcon.cafe', 'sendfalcon.bar', 'sendfalcon.pub', 'sendfalcon.grill', 'dropfalcon.cafe', 'dropfalcon.bar', 'dropfalcon.pub', 'dropfalcon.grill', 'sharefalcon.cafe', 'sharefalcon.bar', 'sharefalcon.pub', 'sharefalcon.grill', 'uploadfalcon.cafe', 'uploadfalcon.bar', 'uploadfalcon.pub', 'uploadfalcon.grill', 'storefalcon.cafe', 'storefalcon.bar', 'storefalcon.pub', 'storefalcon.grill', 'transferfalcon.cafe', 'transferfalcon.bar', 'transferfalcon.pub', 'transferfalcon.grill', 'filehawk.pizza', 'filehawk.wine', 'filehawk.beer', 'filehawk.coffee', 'sendhawk.pizza', 'sendhawk.wine', 'sendhawk.beer', 'sendhawk.coffee', 'drophawk.pizza', 'drophawk.wine', 'drophawk.beer', 'drophawk.coffee', 'sharehawk.pizza', 'sharehawk.wine', 'sharehawk.beer', 'sharehawk.coffee', 'uploadhawk.pizza', 'uploadhawk.wine', 'uploadhawk.beer', 'uploadhawk.coffee', 'storehawk.pizza', 'storehawk.wine', 'storehawk.beer', 'storehawk.coffee', 'transferhawk.pizza', 'transferhawk.wine', 'transferhawk.beer', 'transferhawk.coffee', 'fileeagle.pizza', 'fileeagle.wine', 'fileeagle.beer', 'fileeagle.coffee', 'sendeagle.pizza', 'sendeagle.wine', 'sendeagle.beer', 'sendeagle.coffee', 'dropeagle.pizza', 'dropeagle.wine', 'dropeagle.beer', 'dropeagle.coffee', 'shareeagle.pizza', 'shareeagle.wine', 'shareeagle.beer', 'shareeagle.coffee', 'uploadeagle.pizza', 'uploadeagle.wine', 'uploadeagle.beer', 'uploadeagle.coffee', 'storeeagle.pizza', 'storeeagle.wine', 'storeeagle.beer', 'storeeagle.coffee', 'transfereagle.pizza', 'transfereagle.wine', 'transfereagle.beer', 'transfereagle.coffee', 'filecondor.whiskey', 'filecondor.gin', 'filecondor.tequila', 'filecondor.bourbon', 'sendcondor.whiskey', 'sendcondor.gin', 'sendcondor.tequila', 'sendcondor.bourbon', 'dropcondor.whiskey', 'dropcondor.gin', 'dropcondor.tequila', 'dropcondor.bourbon', 'sharecondor.whiskey', 'sharecondor.gin', 'sharecondor.tequila', 'sharecondor.bourbon', 'uploadcondor.whiskey', 'uploadcondor.gin', 'uploadcondor.tequila', 'uploadcondor.bourbon', 'storecondor.whiskey', 'storecondor.gin', 'storecondor.tequila', 'storecondor.bourbon', 'transfercondor.whiskey', 'transfercondor.gin', 'transfercondor.tequila', 'transfercondor.bourbon', 'fileosprey.whiskey', 'fileosprey.gin', 'fileosprey.tequila', 'fileosprey.bourbon', 'sendosprey.whiskey', 'sendosprey.gin', 'sendosprey.tequila', 'sendosprey.bourbon', 'droposprey.whiskey', 'droposprey.gin', 'droposprey.tequila', 'droposprey.bourbon', 'shareosprey.whiskey', 'shareosprey.gin', 'shareosprey.tequila', 'shareosprey.bourbon', 'uploadosprey.whiskey', 'uploadosprey.gin', 'uploadosprey.tequila', 'uploadosprey.bourbon', 'storeosprey.whiskey', 'storeosprey.gin', 'storeosprey.tequila', 'storeosprey.bourbon', 'transferosprey.whiskey', 'transferosprey.gin', 'transferosprey.tequila', 'transferosprey.bourbon', 'filekestrel.sake', 'filekestrel.cider', 'filekestrel.mezcal', 'filekestrel.absinthe', 'sendkestrel.sake', 'sendkestrel.cider', 'sendkestrel.mezcal', 'sendkestrel.absinthe', 'dropkestrel.sake', 'dropkestrel.cider', 'dropkestrel.mezcal', 'dropkestrel.absinthe', 'sharekestrel.sake', 'sharekestrel.cider', 'sharekestrel.mezcal', 'sharekestrel.absinthe', 'uploadkestrel.sake', 'uploadkestrel.cider', 'uploadkestrel.mezcal', 'uploadkestrel.absinthe', 'storekestrel.sake', 'storekestrel.cider', 'storekestrel.mezcal', 'storekestrel.absinthe', 'transferkestrel.sake', 'transferkestrel.cider', 'transferkestrel.mezcal', 'transferkestrel.absinthe', 'fileharrier.sake', 'fileharrier.cider', 'fileharrier.mezcal', 'fileharrier.absinthe', 'sendharrier.sake', 'sendharrier.cider', 'sendharrier.mezcal', 'sendharrier.absinthe', 'dropharrier.sake', 'dropharrier.cider', 'dropharrier.mezcal', 'dropharrier.absinthe', 'shareharrier.sake', 'shareharrier.cider', 'shareharrier.mezcal', 'shareharrier.absinthe', 'uploadharrier.sake', 'uploadharrier.cider', 'uploadharrier.mezcal', 'uploadharrier.absinthe', 'storeharrier.sake', 'storeharrier.cider', 'storeharrier.mezcal', 'storeharrier.absinthe', 'transferharrier.sake', 'transferharrier.cider', 'transferharrier.mezcal', 'transferharrier.absinthe', 'filemerlin.grappa', 'filemerlin.ouzo', 'filemerlin.raki', 'filemerlin.sambuca', 'sendmerlin.grappa', 'sendmerlin.ouzo', 'sendmerlin.raki', 'sendmerlin.sambuca', 'dropmerlin.grappa', 'dropmerlin.ouzo', 'dropmerlin.raki', 'dropmerlin.sambuca', 'sharemerlin.grappa', 'sharemerlin.ouzo', 'sharemerlin.raki', 'sharemerlin.sambuca', 'uploadmerlin.grappa', 'uploadmerlin.ouzo', 'uploadmerlin.raki', 'uploadmerlin.sambuca', 'storemerlin.grappa', 'storemerlin.ouzo', 'storemerlin.raki', 'storemerlin.sambuca', 'transfermerlin.grappa', 'transfermerlin.ouzo', 'transfermerlin.raki', 'transfermerlin.sambuca', 'filehobby.grappa', 'filehobby.ouzo', 'filehobby.raki', 'filehobby.sambuca', 'sendhobby.grappa', 'sendhobby.ouzo', 'sendhobby.raki', 'sendhobby.sambuca', 'drophobby.grappa', 'drophobby.ouzo', 'drophobby.raki', 'drophobby.sambuca', 'sharehobby.grappa', 'sharehobby.ouzo', 'sharehobby.raki', 'sharehobby.sambuca', 'uploadhobby.grappa', 'uploadhobby.ouzo', 'uploadhobby.raki', 'uploadhobby.sambuca', 'storehobby.grappa', 'storehobby.ouzo', 'storehobby.raki', 'storehobby.sambuca', 'transferhobby.grappa', 'transferhobby.ouzo', 'transferhobby.raki', 'transferhobby.sambuca', 'filewizard.cognac', 'filewizard.brandy', 'filewizard.whisky', 'filewizard.vermouth', 'sendwizard.cognac', 'sendwizard.brandy', 'sendwizard.whisky', 'sendwizard.vermouth', 'dropwizard.cognac', 'dropwizard.brandy', 'dropwizard.whisky', 'dropwizard.vermouth', 'sharewizard.cognac', 'sharewizard.brandy', 'sharewizard.whisky', 'sharewizard.vermouth', 'uploadwizard.cognac', 'uploadwizard.brandy', 'uploadwizard.whisky', 'uploadwizard.vermouth', 'storewizard.cognac', 'storewizard.brandy', 'storewizard.whisky', 'storewizard.vermouth', 'transferwizard.cognac', 'transferwizard.brandy', 'transferwizard.whisky', 'transferwizard.vermouth', 'filepirate.cognac', 'filepirate.brandy', 'filepirate.whisky', 'filepirate.vermouth', 'sendpirate.cognac', 'sendpirate.brandy', 'sendpirate.whisky', 'sendpirate.vermouth', 'droppirate.cognac', 'droppirate.brandy', 'droppirate.whisky', 'droppirate.vermouth', 'sharepirate.cognac', 'sharepirate.brandy', 'sharepirate.whisky', 'sharepirate.vermouth', 'uploadpirate.cognac', 'uploadpirate.brandy', 'uploadpirate.whisky', 'uploadpirate.vermouth', 'storepirate.cognac', 'storepirate.brandy', 'storepirate.whisky', 'storepirate.vermouth', 'transferpirate.cognac', 'transferpirate.brandy', 'transferpirate.whisky', 'transferpirate.vermouth', 'filecaptain.port', 'filecaptain.sherry', 'filecaptain.madeira', 'filecaptain.marsala', 'sendcaptain.port', 'sendcaptain.sherry', 'sendcaptain.madeira', 'sendcaptain.marsala', 'dropcaptain.port', 'dropcaptain.sherry', 'dropcaptain.madeira', 'dropcaptain.marsala', 'sharecaptain.port', 'sharecaptain.sherry', 'sharecaptain.madeira', 'sharecaptain.marsala', 'uploadcaptain.port', 'uploadcaptain.sherry', 'uploadcaptain.madeira', 'uploadcaptain.marsala', 'storecaptain.port', 'storecaptain.sherry', 'storecaptain.madeira', 'storecaptain.marsala', 'transfercaptain.port', 'transfercaptain.sherry', 'transfercaptain.madeira', 'transfercaptain.marsala', 'filesailor.port', 'filesailor.sherry', 'filesailor.madeira', 'filesailor.marsala', 'sendsailor.port', 'sendsailor.sherry', 'sendsailor.madeira', 'sendsailor.marsala', 'dropsailor.port', 'dropsailor.sherry', 'dropsailor.madeira', 'dropsailor.marsala', 'sharesailor.port', 'sharesailor.sherry', 'sharesailor.madeira', 'sharesailor.marsala', 'uploadsailor.port', 'uploadsailor.sherry', 'uploadsailor.madeira', 'uploadsailor.marsala', 'storesailor.port', 'storesailor.sherry', 'storesailor.madeira', 'storesailor.marsala', 'transfersailor.port', 'transfersailor.sherry', 'transfersailor.madeira', 'transfersailor.marsala', // R164 bare file-host kin fresh stems .port/.sherry/.madeira/.marsala (homepage/drive/youtube/social/cloudflarestream/mediadelivery/invideo/x/mega/dropbox bare-path NOT loosened)
  // R163 bare file-host kin fresh stems .cognac/.brandy/.whisky/.vermouth (homepage/drive/youtube/social/cloudflarestream/mediadelivery/invideo/x/mega/dropbox bare-path NOT loosened)
  // R162 bare file-host kin fresh stems .grappa/.ouzo/.raki/.sambuca (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  // R161 bare file-host kin fresh stems .sake/.cider/.mezcal/.absinthe (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  // R160 bare file-host kin fresh stems .whiskey/.gin/.tequila/.bourbon (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
   // R159 bare file-host kin fresh stems .pizza/.wine/.beer/.coffee (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  // R158 bare file-host kin fresh stems .cafe/.bar/.pub/.grill (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
   // R157 bare file-host kin fresh stems .deli/.bistro/.bakery/.dessert (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  // R156 bare file-host kin fresh stems .sushi/.burger/.taco/.ramen (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  // R155 bare file-host kin fresh stems .restaurant/.kitchen/.recipes/.cooking (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  // R142 bare file-host kin .info/.mobi/.name/.asia (social/cloudflarestream/mediadelivery/invideo bare-path NOT loosened)
  '0x0.st', 'mega.io', 'icloud.com', 'filehosting.org', 'uploadnow.io', 'file-upload.net', 'file-upload.com', 'tmp.ninja', 'temp.sh', 'oshi.at', 'ttm.sh', // R124 bare file-host/storage kin (social/cloudflarestream bare-path NOT loosened)
  'akamaiedge.net', 'edgekey.net', 'akamaitech.net', 'azurefd.net', 'trafficmanager.net', 'footprints.net', 'panthercdn.com', 'highwinds.com', 'internap.com', 'cloudfront.net', 'akamaihd.net', // R116 bare CDN hosts
  'azureedge.net', 'msecnd.net', 'bitgravity.com', 'edgecastcdn.net', 'llnwd.net', 'hwcdn.net', 'cachefly.net', 'edgesuite.net', 'cdn77.com', 'gcore.com', 'limelight.com', 'medianova.com', 'azion.com', 'section.io', 'quantil.com', 'chinacache.com', 'cdnetworks.com', 'leaseweb.com', 'gumlet.io', 'afreeca.com', 'peer5.com', 'swarmify.com', 'cloudimage.io', 'sirv.com', 'filestack.com', 'uploadcare.com', 'keycdn.com', 'stackpath.com', 'akamai.com', 'fastly.com', 'streamio.com', 'videodelivery.net', 'ecamm.com', 'melonapp.com', 'imagekit.io', 'cloudinary.com', 'hippo.video', 'cincopa.com', 'dubb.com', 'wave.video', 'xsplit.com', '3q.video', 'vzaar.com', 'wowza.com', 'nanocosmos.de', 'millicast.com', 'justin.tv', 'blip.tv', 'stage6.com', 'revver.com', 'ooyala.com', 'livepeer.org', 'bunny.net', 'echo360.com', 'screencast.com', 'clipchamp.com', 'veed.io', 'gfycat.com', 'imgur.com', 'clapper.app', 'owncast.online', 'streamlabs.com', 'fastpix.io', 'castr.com', 'golightstream.com', 'vimeo.com', 'joinpeertube.org', 'sohu.com', 'naver.com', 'stream.me', 'azubu.tv', 'mlg.tv', 'vid.me', 'vine.co', 'periscope.tv', 'younow.com', 'liveme.com', 'bigo.tv', 'tango.me', 'imo.im', 'diode.zone', 'tilvids.com', 'spectra.video', 'ustream.tv', 'livestream.com', 'twitcasting.tv', 'openrec.tv', 'mildom.com', 'huya.com', 'douyu.com', 'theta.tv', 'vaughnlive.tv', 'picarto.tv', 'vimm.tv', 'glimesh.tv', 'caffeine.tv', 'rooter.gg', 'loco.gg', 'mxplayer.in', 'zee5.com', 'sonyliv.com', 'hotstar.com', 'jiocinema.com', 'erosnow.com', 'hungama.com', 'aha.video', 'sunnxt.com', 'hoichoi.tv', 'd.tube', 'lbry.tv', 'player.vimeo.com', 'mixer.com', 'beam.pro', 'smashcast.tv', 'hitbox.tv', 'mgtv.com', 'ixigua.com', 'nimo.tv', 'booyah.live', 'snackvideo.com', 'mojapp.in', 'sharechat.com', 'chingari.io', 'roposo.com', 'vidio.com', 'viu.com', 'iflix.com', 'catchplay.com', 'mewatch.sg', 'tenor.com', 'smotrim.ru', 'ivi.ru', 'kinopoisk.ru', 'megogo.net', 'pluto.tv', 'tubi.tv', 'freevee.com', 'crackle.com', 'plex.tv', 'roku.com', 'fubo.tv', 'sling.com', 'philo.com', 'hayu.com', 'britbox.com', 'acorn.tv', 'peertube.tv', 'veoh.com', 'metacafe.com', 'vbox7.com', 'dzen.ru', 'youku.com', 'iqiyi.com', 'v.qq.com', 'acfun.cn', '56.com', 'myvideo.de', 'clipfish.de', 'sevenload.com', 'maxdome.de', 'joyn.de', 'player.fm', 'rss.com', 'captivate.fm', 'simplecast.com', 'acast.com', 'iheart.com', 'overcast.fm', 'pca.st', 'tunein.com', // R61 podcast hosts
  'megaphone.fm', 'art19.com', 'omny.fm', 'audioboom.com', 'creators.spotify.com', // R98 show hosts
  'sproutvideo.com', 'dacast.com', 'gumlet.com', 'vdocipher.com', 'bunnycdn.com', 'api.video', 'jwplatform.com', 'hearthis.at', 'wistia.com', 'dlive.tv', 'nebula.tv', 'floatplane.com', 'panopto.com', 'kaltura.com', 'brightcove.com', 'jwplayer.com', 'echo360.org', 'yuja.com', 'mediasite.com', 'curiositystream.com', 'magellantv.com', 'watchnebula.com', // R100 recording hosts
  'podigee.io', 'restream.io', // R99 bare recording hosts
  'spreaker.com', 'anchor.fm', 'podcasters.spotify.com', 'podomatic.com', 'blogtalkradio.com', 'redcircle.com', 'riverside.fm', 'descript.com', 'tella.tv', 'screenpal.com', 'screencast.com', 'komododecks.com', // R62 podcast/record hosts
  'libsyn.com', 'zencastr.com', 'veed.io', 'otter.ai', 'fireflies.ai', 'tldv.io', // R63 record/transcript hosts
  'read.ai', 'meetgeek.ai', 'sembly.ai', 'notta.ai', 'sonix.ai', 'trint.com', 'happyscribe.com', // R64 meeting/transcript hosts
  'avoma.com', 'chorus.ai', 'gong.io', 'airgram.io', 'supernormal.com', 'meetjamie.ai', 'bluedothq.com', 'bluedot.so', // R65 meeting/transcript hosts
  'granola.ai', 'krisp.ai', 'circleback.ai', 'meetrecord.com', 'fellow.app', 'scribbl.co', // R66 meeting/transcript hosts
  'tactiq.io', 'voicenotes.com', 'plaud.ai', 'limitless.ai', 'clari.com', 'dovetail.com', // R67 meeting/transcript hosts
  'wudpecker.io', 'nyota.ai', 'hyprnote.com', 'spellar.ai', 'meetily.ai', 'assemblyai.com', // R68 meeting/transcript hosts
  'sybill.ai', 'deepgram.com', 'rev.com', 'squadcast.fm', 'podcastle.ai', 'cleanvoice.ai', // R69 meeting/transcript hosts
  'speechmatics.com', 'gladia.io', 'rev.ai', 'balto.ai', 'observe.ai', 'cresta.com', // R70 meeting/transcript hosts
  'castmagic.io', 'podsqueeze.com', 'auphonic.com', 'elevenlabs.io', 'murf.ai', 'lovo.ai', // R71 meeting/transcript hosts
  'speechify.com', 'play.ht', 'wellsaidlabs.com', 'resemble.ai', 'typecast.ai', 'voicemaker.in', // R72 meeting/transcript hosts
  'pictory.ai', 'invideo.io', 'runwayml.com', 'pika.art', 'lumalabs.ai', 'kapwing.com', // R74 meeting/transcript hosts
  'klingai.com', 'hailuoai.video', 'vidu.com', 'haiper.ai', 'leonardo.ai', 'ideogram.ai', // R75 meeting/transcript hosts
  'freepik.com', 'krea.ai', 'recraft.ai', // R76 meeting/transcript hosts
  'midjourney.com', 'stability.ai', 'playgroundai.com', 'lexica.art', // R77 meeting/transcript hosts
  'viggle.ai', 'hedra.com', // R78 meeting/transcript hosts
  'opusclip.com', // R79 meeting/transcript hosts
  'elai.io', 'hourone.ai', 'deepbrain.io', // R80 meeting/transcript hosts
  'tavus.io', // R81 meeting/transcript hosts
  'aiva.ai', 'soundraw.io', // R82 meeting/transcript hosts
  'boomy.com', 'ampermusic.com', 'amper.ai', 'jukedeck.com', 'ecrettmusic.com', 'ecrett.com', // R83 meeting/transcript hosts
  'bandlab.com', 'splice.com', 'landr.com', 'hooktheory.com', // R84 meeting/transcript hosts
  'audius.co', 'beatstars.com', 'airbit.com', // R85 meeting/transcript hosts (soundcloud R59)
  'qobuz.com', // R86 audio host (deezer/tidal R60)
  'music.apple.com', // R92 Apple Music share/album/song/playlist
  'podcastrepublic.net', 'antennapod.org', 'podtail.com', 'chartable.com', 'goodpods.com', 'podverse.fm', 'fountain.fm', 'truefans.fm', 'podcasts.google.com', // R97 podcast hosts
  'castro.fm', 'podcastaddict.com', 'stitcher.com', 'radiopublic.com', 'breaker.audio', 'music.amazon.com', // R96 podcast hosts
  'listennotes.com', 'podchaser.com', // R95 podcast hosts
  'pocketcasts.com', 'podbay.fm', // R94 podcast hosts
  'napster.com', 'anghami.com', // R87 audio hosts
  'boomplay.com', 'jiosaavn.com', // R88 audio hosts
  'wynk.in', 'gaana.com', // R89 audio hosts
  'hungama.com', 'saavn.com', // R90 audio hosts
  'narakeet.com', 'fliki.ai', 'synthesia.io', 'heygen.com', 'd-id.com', 'colossyan.com', // R73 meeting/transcript hosts
  'fireside.fm', 'reverbnation.com', 'clyp.it', 'vocaroo.com', 'speakpipe.com', 'chirbit.com', 'podurama.com', // R102 bare recording hosts
  'threads.net', 'reddit.com', 'linkedin.com', 't.me', 'soundcloud.com', 'spotify.com', 'podcasts.apple.com', 'bsky.app', 'vidyard.com', 'wistia.net', 'mux.com', 'mediadelivery.net', 'cloudflarestream.com' // R59 social/audio/embed hosts
];

/** True when the URL's hostname is a recording host (or a subdomain of one). */
function parseHttpUrl(url: unknown): URL | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const u = new URL(url.trim());
    // Round16: javascript:/ftp: URLs can carry a recording hostname —
    // only http(s) links may ever be harvested/published as recordings.
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u;
  } catch {
    return null;
  }
}

function hostOf(u: URL): string {
  // Trailing-dot FQDN (youtube.com.) is the same host.
  return u.hostname.toLowerCase().replace(/\.$/, '');
}

export function isRecordingLinkUrl(url: string): boolean {
  const u = parseHttpUrl(url);
  if (!u) return false;
  const hostname = hostOf(u);
  // R120: regional S3 (s3.eu-west-1.amazonaws.com /
  // bucket.s3.eu-west-1.amazonaws.com) is not a subdomain of
  // s3.amazonaws.com; other amazonaws.com hosts stay unharvestable.
  if (/^(?:[^.]+\.)?s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(hostname)) return true;
  return RECORDING_LINK_HOSTS.some(
    (host) => hostname === host || hostname.endsWith(`.${host}`)
  );
}

/**
 * Round16: a recording HOST is not a recording — channel pages,
 * homepages and pricing pages printed in a report footer were harvested
 * as "the lesson recording". Only recording-shaped paths qualify.
 */
function isRecordingShapedUrl(url: string): boolean {
  const u = parseHttpUrl(url);
  if (!u) return false;
  const host = hostOf(u);
  const path = u.pathname;
  const seg = path.split('/').filter(Boolean);
  if (host === 'grain.co' || host.endsWith('.grain.co') || host === 'grain.com' || host.endsWith('.grain.com')) {
    return seg.length >= 1;
  }
  if (host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com')
    || host === 'zoomgov.com' || host.endsWith('.zoomgov.com')) { // R50
    return path.toLowerCase().startsWith('/rec/') && seg.length >= 2;
  }
  if (host === 'youtu.be') return seg.length >= 1;
  if (host === 'youtube.com' || host.endsWith('.youtube.com')
    || host === 'youtube-nocookie.com' || host.endsWith('.youtube-nocookie.com')) { // R50
    if (path === '/watch') return Boolean(u.searchParams.get('v'));
    // R93: YouTube Music share/playlist/podcast + youtube share.
    if (seg[0] === 'playlist') return Boolean(u.searchParams.get('list')) || seg.length >= 2;
    return ['shorts', 'live', 'embed', 'v', 'clip', 'share', 'podcast', 'album'].includes(seg[0] || '') && seg.length >= 2; // R52 /clip/
  }
  if (host === 'loom.com' || host.endsWith('.loom.com')) {
    return seg.length >= 1; // R102 bare loom.com
  }
  if (host === 'dai.ly') return seg.length >= 1; // R51
  if (host === 'streamable.com' || host.endsWith('.streamable.com')) return seg.length >= 1; // R54
  if (host === 'dailymotion.com' || host.endsWith('.dailymotion.com')) { // R51
    // R53: geo.dailymotion.com/player.html?video=x… embed shape.
    if (seg[0] === 'player.html') return Boolean(u.searchParams.get('video'));
    return seg.length >= 1; // R103 bare dailymotion.com
  }
  // R55: file-share hosts — only file/share-shaped paths qualify.
  if (host === 'mega.nz' || host.endsWith('.mega.nz')) return seg[0] === 'file' && seg.length >= 2;
  if (host === 'dropbox.com' || host.endsWith('.dropbox.com')) return (seg[0] === 's' || (seg[0] === 'scl' && seg[1] === 'fi')) && seg.length >= 2;
  if (host === 'we.tl') return seg.length >= 1;
  if (host === 'fathom.video' || host.endsWith('.fathom.video')) return seg[0] === 'share' && seg.length >= 2;
  // R56: stream/social/file-share recording hosts, shaped paths only.
  if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) return seg.length >= 1; // R103 bare twitch.tv
  if (host === 'rumble.com' || host.endsWith('.rumble.com')) return seg.length >= 1; // R99 bare rumble
  if (host === 'fb.watch') return seg.length >= 1;
  if (host === '1drv.ms') return seg.length >= 2;
  if (host === 'photos.app.goo.gl') return seg.length >= 1;
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) return (seg[0] === 'reel' || seg[0] === 'p') && seg.length >= 2;
  // R57: social/video hosts — only video-shaped paths qualify.
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return (seg[1] === 'video' && seg.length >= 3) || (host.startsWith('vm.') && seg.length >= 1);
  if (host === 'facebook.com' || host.endsWith('.facebook.com')) return (seg[0] === 'watch' && Boolean(u.searchParams.get('v'))) || (seg[1] === 'videos' && seg.length >= 3);
  if (host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com')) return seg[1] === 'status' && seg.length >= 3;
  if (host === 'odysee.com' || host.endsWith('.odysee.com')) return seg.length >= 1; // R99 bare odysee
  if (host === 'bitchute.com' || host.endsWith('.bitchute.com')) return seg.length >= 1; // R103 bare bitchute.com
  // R58: video hosts — only video-shaped paths qualify.
  if (host === 'snapchat.com' || host.endsWith('.snapchat.com')) return seg[0] === 'spotlight' && seg.length >= 2;
  if (host === 'pinterest.com' || host.endsWith('.pinterest.com')) return seg[0] === 'pin' && seg.length >= 2;
  if (host === 'kick.com' || host.endsWith('.kick.com')) return seg.length >= 1; // R100 bare kick
  if (host === 'trovo.live' || host.endsWith('.trovo.live')) return seg.length >= 1; // R100 bare trovo
  if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) return seg.length >= 1; // R106 bare bilibili.com
  if (host === 'nicovideo.jp' || host.endsWith('.nicovideo.jp')) return seg.length >= 1; // R106 bare nicovideo.jp
  if (host === 'vk.com' || host.endsWith('.vk.com')) return /^video\d+_\d+$/.test(seg[0] || '');
  if (host === 'ok.ru' || host.endsWith('.ok.ru')) return seg.length >= 1; // R106 bare ok.ru
  if (host === 'rutube.ru' || host.endsWith('.rutube.ru')) return seg.length >= 1; // R106 bare rutube.ru
  // R59: social/audio/embed hosts — only shaped paths qualify.
  if (host === 'threads.net' || host.endsWith('.threads.net')) return (seg[0] || '').startsWith('@') && seg[1] === 'post' && seg.length >= 3;
  if (host === 'reddit.com' || host.endsWith('.reddit.com')) return seg[0] === 'r' && seg[2] === 'comments' && seg.length >= 4;
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return seg[0] === 'posts' && seg.length >= 2;
  if (host === 't.me') return seg.length >= 2;
  if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com')) return seg.length >= 1 && !['discover', 'search', 'stream', 'upload'].includes(seg[0] || ''); // R102 bare soundcloud.com
  if ((host === 'spotify.com' || host.endsWith('.spotify.com')) && host !== 'podcasters.spotify.com' && host !== 'creators.spotify.com') return (seg[0] === 'episode' || seg[0] === 'show' || seg[0] === 'share' || seg[0] === 'track') && seg.length >= 2; // R91 share/track; R62 podcasters
  if (host === 'podcasts.apple.com' || host.endsWith('.podcasts.apple.com')) return seg.length >= 2 && (seg.some((x) => x.startsWith('id')) || seg[0] === 'podcast' || Boolean(u.searchParams.get('i'))); // R97 /podcast/
  // R92: Apple Music share/album/song/playlist unharvestable.
  if (host === 'music.apple.com' || host.endsWith('.music.apple.com')) return (seg[0] === 'share' && seg.length >= 2) || seg.some((x, i) => (x === 'album' || x === 'song' || x === 'playlist') && Boolean(seg[i + 1]));
  if (host === 'bsky.app' || host.endsWith('.bsky.app')) return seg[0] === 'profile' && seg[2] === 'post' && seg.length >= 4;
  if (host === 'vidyard.com' || host.endsWith('.vidyard.com')) return seg.length >= 1; // R101 bare vidyard.com
  if (host === 'wistia.net' || host.endsWith('.wistia.net')) return seg.length >= 1; // R100 bare wistia embed
  if (host === 'mux.com' || host.endsWith('.mux.com')) return seg.length >= 1; // R101 bare mux.com
  if (host === 'mediadelivery.net' || host.endsWith('.mediadelivery.net')) return (seg[0] === 'play' || seg[0] === 'embed') && seg.length >= 3;
  if (host === 'cloudflarestream.com' || host.endsWith('.cloudflarestream.com')) return seg.length >= 2 && (seg[1] === 'iframe' || seg[1] === 'watch');
  // R60: archive/audio hosts — only shaped paths qualify.
  if (host === 'archive.org' || host.endsWith('.archive.org')) return seg.length >= 1; // R106 bare archive.org
  if (host === 'bandcamp.com' || host.endsWith('.bandcamp.com')) return seg.length >= 1; // R101 bare bandcamp.com
  if (host === 'mixcloud.com' || host.endsWith('.mixcloud.com')) return seg.length >= 1 && !['discover', 'search', 'upload', 'live'].includes(seg[0] || ''); // R101 bare mixcloud.com
  if (host === 'audiomack.com' || host.endsWith('.audiomack.com')) return seg.length >= 1; // R101 bare audiomack.com
  if (host === 'podbean.com' || host.endsWith('.podbean.com')) return seg.length >= 1 || (seg[0] === 'media' && seg[1] === 'share' && seg.length >= 3) || (seg[0] === 'e' && seg.length >= 2) || (seg[0] === 'ew' && seg.length >= 2); // R63 /ew/
  if (host === 'buzzsprout.com' || host.endsWith('.buzzsprout.com')) return seg.length >= 1; // R98 bare show
  if (host === 'transistor.fm' || host.endsWith('.transistor.fm')) return seg.length >= 1; // R98 bare show; R63 /s/
  if (host === 'castbox.fm' || host.endsWith('.castbox.fm')) return seg.length >= 1; // R101 bare castbox.fm
  if (host === 'pocketcasts.com' || host.endsWith('.pocketcasts.com')) return (seg[0] === 'share' || seg[0] === 'podcast' || seg[0] === 'episode') && seg.length >= 2; // R94
  if (host === 'podbay.fm' || host.endsWith('.podbay.fm')) return (seg[0] === 'p' || seg[0] === 'podcast') && seg.length >= 2; // R94
  if (host === 'podcastrepublic.net' || host.endsWith('.podcastrepublic.net')) return seg[0] === 'podcast' && seg.length >= 2; // R97
  if (host === 'antennapod.org' || host.endsWith('.antennapod.org')) return seg[0] === 'podcast' && seg.length >= 2; // R97
  if (host === 'podtail.com' || host.endsWith('.podtail.com')) return seg.some((x, i) => x === 'podcast' && Boolean(seg[i + 1])); // R97
  if (host === 'chartable.com' || host.endsWith('.chartable.com')) return seg[0] === 'podcasts' && seg.length >= 2; // R97
  if (host === 'goodpods.com' || host.endsWith('.goodpods.com')) return seg.length >= 1; // R102 bare goodpods.com
  if (host === 'podverse.fm' || host.endsWith('.podverse.fm')) return seg[0] === 'episode' && seg.length >= 2; // R97
  if (host === 'fountain.fm' || host.endsWith('.fountain.fm')) return seg.length >= 1; // R102 bare fountain.fm
  if (host === 'truefans.fm' || host.endsWith('.truefans.fm')) return seg.length >= 1; // R97
  if (host === 'podcasts.google.com') return seg[0] === 'feed' && seg.length >= 2; // R97
  if (host === 'castro.fm' || host.endsWith('.castro.fm')) return seg[0] === 'episode' && seg.length >= 2; // R96
  if (host === 'podcastaddict.com' || host.endsWith('.podcastaddict.com')) return (seg[0] === 'episode' || seg[0] === 'podcast') && seg.length >= 2; // R96
  if (host === 'stitcher.com' || host.endsWith('.stitcher.com')) return seg.length >= 1; // R103 bare stitcher.com
  if (host === 'radiopublic.com' || host.endsWith('.radiopublic.com')) return seg[0] === 'show' && seg.length >= 2; // R96
  if (host === 'breaker.audio' || host.endsWith('.breaker.audio')) return seg[0] === 'show' && seg.length >= 2; // R96
  if (host === 'music.amazon.com' || host.endsWith('.music.amazon.com')) return seg[0] === 'podcasts' && seg.length >= 2; // R96
  if (host === 'listennotes.com' || host.endsWith('.listennotes.com')) return seg.length >= 1; // R103 bare listennotes.com
  if (host === 'podchaser.com' || host.endsWith('.podchaser.com')) return seg.length >= 1; // R103 bare podchaser.com
  if (host === 'deezer.com' || host.endsWith('.deezer.com')) return seg.length >= 1; // R103 bare deezer.com // R92 album/song/playlist/podcast; R86 share
  if (host === 'tidal.com' || host.endsWith('.tidal.com')) return seg.length >= 1; // R103 bare tidal.com // R86 share
  if (host === 'streamyard.com' || host.endsWith('.streamyard.com')) return seg.length >= 1; // R99 bare streamyard
  // R61: podcast hosts — only episode-shaped paths qualify.
  if (host === 'niconico.jp' || host.endsWith('.niconico.jp')) return seg.length >= 1; // R106 bare niconico.jp
  if (host === 'fc2.com' || host.endsWith('.fc2.com')) return seg.length >= 1; // R106 bare fc2.com
  if (host === 'pandatv.com' || host.endsWith('.pandatv.com')) return seg.length >= 1; // R106 bare pandatv.com
  if (host === 'afreecatv.com' || host.endsWith('.afreecatv.com')) return seg.length >= 1; // R106 bare afreecatv.com
  if (host === 'sooplive.com' || host.endsWith('.sooplive.com')) return seg.length >= 1; // R106 bare sooplive.com
  if (host === 'chzzk.com' || host.endsWith('.chzzk.com')) return seg.length >= 1; // R106 bare chzzk.com
  if (host === 'kwai.com' || host.endsWith('.kwai.com')) return seg.length >= 1; // R106 bare kwai.com
  if (host === 'likee.video' || host.endsWith('.likee.video')) return seg.length >= 1; // R106 bare likee.video
  if (host === 'triller.co' || host.endsWith('.triller.co')) return seg.length >= 1; // R106 bare triller.co
  if (host === 'coub.com' || host.endsWith('.coub.com')) return seg.length >= 1; // R106 bare coub.com
  if (host === '9gag.com' || host.endsWith('.9gag.com')) return seg.length >= 1; // R106 bare 9gag.com
  if (host === 'tenor.com' || host.endsWith('.tenor.com')) return seg.length >= 1; // R106 bare tenor.com
  if (host === 'stackpathcdn.com' || host.endsWith('.stackpathcdn.com')) return seg.length >= 1; // R118 bare stackpathcdn.com
  if (host === 'b-cdn.net' || host.endsWith('.b-cdn.net')) return seg.length >= 1; // R118 bare b-cdn.net
  if (host === 'fastly.net' || host.endsWith('.fastly.net')) return seg.length >= 1; // R118 bare fastly.net
  if (host === 'gcdn.co' || host.endsWith('.gcdn.co')) return seg.length >= 1; // R118 bare gcdn.co
  if (host === 'leasewebcdn.com' || host.endsWith('.leasewebcdn.com')) return seg.length >= 1; // R118 bare leasewebcdn.com
  if (host === 'cdnvideo.ru' || host.endsWith('.cdnvideo.ru')) return seg.length >= 1; // R118 bare cdnvideo.ru
  if (host === 'gcdn.net' || host.endsWith('.gcdn.net')) return seg.length >= 1; // R118 bare gcdn.net
  if (host === 'cdn77.org' || host.endsWith('.cdn77.org')) return seg.length >= 1; // R118 bare cdn77.org
  if (host === 'digitaloceanspaces.com' || host.endsWith('.digitaloceanspaces.com')) return seg.length >= 1; // R118 bare digitaloceanspaces.com
  if (host === 'linodeobjects.com' || host.endsWith('.linodeobjects.com')) return seg.length >= 1; // R118 bare linodeobjects.com
  if (host === 's3.amazonaws.com' || host.endsWith('.s3.amazonaws.com')) return seg.length >= 1; // R119 bare s3.amazonaws.com
  if (host === 'storage.googleapis.com' || host.endsWith('.storage.googleapis.com')) return seg.length >= 1; // R119 bare storage.googleapis.com
  if (host === 'blob.core.windows.net' || host.endsWith('.blob.core.windows.net')) return seg.length >= 1; // R119 bare blob.core.windows.net
  if (host === 'vimeocdn.com' || host.endsWith('.vimeocdn.com')) return seg.length >= 1; // R119 bare vimeocdn.com
  if (host === 'edgecast.net' || host.endsWith('.edgecast.net')) return seg.length >= 1; // R119 bare edgecast.net
  if (host === 'backblazeb2.com' || host.endsWith('.backblazeb2.com')) return seg.length >= 1; // R119 bare backblazeb2.com
  if (host === 'wasabisys.com' || host.endsWith('.wasabisys.com')) return seg.length >= 1; // R119 bare wasabisys.com
  if (host === 'storjshare.io' || host.endsWith('.storjshare.io')) return seg.length >= 1; // R119 bare storjshare.io
  if (host === 'filestackapi.com' || host.endsWith('.filestackapi.com')) return seg.length >= 1; // R119 bare filestackapi.com
  if (host === 'ucarecdn.com' || host.endsWith('.ucarecdn.com')) return seg.length >= 1; // R119 bare ucarecdn.com
  if (host === 'stackpathdns.com' || host.endsWith('.stackpathdns.com')) return seg.length >= 1; // R120 bare stackpathdns.com
  if (host === 'kxcdn.com' || host.endsWith('.kxcdn.com')) return seg.length >= 1; // R120 bare kxcdn.com
  if (host === 'cdnjs.cloudflare.com' || host.endsWith('.cdnjs.cloudflare.com')) return seg.length >= 1; // R120 bare cdnjs.cloudflare.com
  if (host === 'storage.cloud.google.com' || host.endsWith('.storage.cloud.google.com')) return seg.length >= 1; // R120 bare storage.cloud.google.com
  if (host === 'filestackcontent.com' || host.endsWith('.filestackcontent.com')) return seg.length >= 1; // R120 bare filestackcontent.com
  if (/^(?:[^.]+\.)?s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(host)) return seg.length >= 1; // R120 regional S3
  // R121: bare file-share/storage hosts (social/cloudflarestream
  // bare-path NOT loosened).
  if (['catbox.moe', 'pixeldrain.com', 'gofile.io', 'mediafire.com', 'pcloud.com', 'filen.io', 'icedrive.net', 'koofr.net', 'opendrive.com', 'idrive.com', 'backblaze.com', 'wasabi.com', 'dropboxusercontent.com', 'mega.co.nz'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R122: bare file-transfer/storage hosts (social/
  // cloudflarestream bare-path NOT loosened).
  if (['transfer.sh', 'file.io', 'anonfiles.com', 'bayfiles.com', 'letsupload.io', 'uploadfiles.io', 'sendspace.com', 'zippyshare.com', 'solidfiles.com', 'tusfiles.com', 'krakenfiles.com', 'qiwi.gg', 'filebin.net', 'tmpfiles.org', 'filetransfer.io', 'wetransfer.com', 'fromsmash.com', 'transfernow.net', 'swisstransfer.com', 'jumpshare.com', 'hightail.com', 'box.com', 'sync.com', 'tresorit.com', 'seafile.com', 'nextcloud.com', 'owncloud.com', 'arweave.net', 'ipfs.io', 'dweb.link', 'gateway.pinata.cloud', 'cloudflare-ipfs.com'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R123: bare file-host/storage hosts (social/
  // cloudflarestream bare-path NOT loosened).
  if (['upload.ee', 'workupload.com', 'mega.nz', 'sendgb.com', 'uptobox.com', 'rapidgator.net', 'nitroflare.com', 'turbobit.net', 'filefactory.com', 'depositfiles.com', 'uploaded.net', '1fichier.com', 'vikingfile.com', 'buzzheavier.com', 'filemail.com', 'myairbridge.com', 'sendthisfile.com', 'internxt.com', 'spideroak.com', 'storj.io', 'filebase.com', 'transfer.it', 'hexupload.net', 'ddownload.com', 'keep2share.cc', 'proton.me', 'elephantdrive.com', 'carbonite.com', 'web3.storage', 'nft.storage', 'fleek.co'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R124: bare file-host/storage hosts (social/
  // cloudflarestream bare-path NOT loosened).
  // R125: bare file-host hosts (social/cloudflarestream
  // bare-path NOT loosened).
  // R126: katfile/filespace/uploadgig/alfafile/clicknupload/
  // usersdrive/megaup/filedropper/yourfilelink bare hosts.
  // R127: tusfiles.net/hitfile/upstore/filepost/fileshark/
  // uploadboy/datanodes/filepup/swiftuploads bare hosts.
  // R128: filer/tezfiles/filejoker/mixdrop/streamtape/
  // doodstream bare hosts.
  if (['filer.net', 'tezfiles.com', 'filejoker.net', 'mixdrop.co', 'streamtape.com', 'doodstream.com'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R129: 4shared/hotfile/easybytez/rosefile/takefile/fboom/
  // filefox/upload.ac bare hosts.
  if (['4shared.com', 'hotfile.com', 'easybytez.com', 'rosefile.net', 'takefile.link', 'fboom.me', 'filefox.cc', 'upload.ac'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R130: freefilehosting/dailyuploads/uploadbaz/anonfile/
  // upfiles/filepost.io/tempfiles.org bare hosts.
  if (['freefilehosting.com', 'dailyuploads.net', 'uploadbaz.com', 'anonfile.com', 'upfiles.com', 'filepost.io', 'tempfiles.org'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R131: mexashare/sharemods/simfileshare/uploadrar/filedot/
  // dood.to/streamvid/vidmoly/voe/filemoon/streamtape.to/
  // drop.download/userscloud bare hosts.
  if (['mexashare.com', 'sharemods.com', 'simfileshare.com', 'uploadrar.com', 'filedot.to', 'dood.to', 'streamvid.net', 'vidmoly.to', 'voe.sx', 'filemoon.sx', 'streamtape.to', 'drop.download', 'userscloud.com'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R132: uploaded.to/streamwish/filelions/vidhide/
  // streamruby/luluvdo/fembed/streamlare/vup.to/
  // share-online bare hosts.
  if (['uploaded.to', 'streamwish.com', 'filelions.to', 'vidhide.com', 'streamruby.com', 'luluvdo.com', 'fembed.com', 'streamlare.com', 'vup.to', 'share-online.biz'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R133: depfile/filestore/streamhub/vidcloud/vidoza/upstream/
  // streamhide/filemoon.to/lulustream/streamwish.to/filelions.com/
  // vidhide.to/streamruby.to/fembed.net/streamlare.to/sbembed/
  // streamsb/watchsb/sbplay/sbvideo/dood.* bare hosts.
  if (['depfile.com', 'filestore.me', 'streamhub.to', 'vidcloud.co', 'vidoza.net', 'upstream.to', 'streamhide.to', 'filemoon.to', 'lulustream.com', 'streamwish.to', 'filelions.com', 'vidhide.to', 'streamruby.to', 'fembed.net', 'streamlare.to', 'sbembed.com', 'streamsb.net', 'watchsb.com', 'sbplay.org', 'sbvideo.net', 'dood.watch', 'dood.li', 'dood.la', 'dood.pm', 'dood.wf', 'dood.sh', 'dood.so', 'dood.cx', 'dood.re', 'dood.yt', 'dood.si', 'dood.su'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R134: vidlox/supervideo/waaw/netu/hqq/vudeo/clipwatching/
  // aparat/vshare/filerio/dropapk/apkadmin/openload/oload/
  // verystream/gounlimited/vidup/vidcloud9/mcloud/
  // vidstreaming/streamango/openloadmovies bare hosts.
  if (['vidlox.me', 'supervideo.tv', 'waaw.to', 'netu.tv', 'hqq.tv', 'vudeo.io', 'clipwatching.com', 'aparat.com', 'vshare.io', 'filerio.in', 'dropapk.to', 'apkadmin.com', 'openload.co', 'oload.stream', 'verystream.com', 'gounlimited.to', 'vidup.io', 'vidcloud9.com', 'mcloud.to', 'vidstreaming.io', 'streamango.com', 'openloadmovies.net'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R135: luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
  // modsfire/up4ever/up-4ever/vidhidepro/filelions.online/
  // mixdrop.to/sx/streamtape.net/dood.stream/doodstream.watch
  // bare hosts.
  // R136: luluvid.io/to/me, vidmoly.com/io, vidtube.me/to/biz,
  // filed.net/me/biz, fastupload.to/me/biz, uploadfiles.to/me,
  // modsfire.io/to/me, up4ever.io/to/me, up-4ever.io/to,
  // vidhidepro.net/io/to, filelions.net/io, mixdrop.com/net/io,
  // streamtape.io, doodstream.net/io bare hosts.
  // R137: same stems .co/.eu/.tv/.cc bare hosts.
  // R138: same stems .online/.site/.website/.space bare hosts.
  // R139: same stems .tech/.store/.fun/.live bare hosts.
  // R140: same stems .world/.today/.life/.club bare hosts.
  // R141: same stems .pro/.vip/.top/.xyz bare hosts.
  if (['luluvid.online', 'luluvid.site', 'luluvid.website', 'luluvid.space', 'vidmoly.online', 'vidmoly.site', 'vidmoly.website', 'vidmoly.space', 'vidtube.online', 'vidtube.site', 'vidtube.website', 'vidtube.space', 'filed.online', 'filed.site', 'filed.website', 'filed.space', 'fastupload.online', 'fastupload.site', 'fastupload.website', 'fastupload.space', 'uploadfiles.online', 'uploadfiles.site', 'uploadfiles.website', 'uploadfiles.space', 'modsfire.online', 'modsfire.site', 'modsfire.website', 'modsfire.space', 'up4ever.online', 'up4ever.site', 'up4ever.website', 'up4ever.space', 'up-4ever.online', 'up-4ever.site', 'up-4ever.website', 'up-4ever.space', 'vidhidepro.online', 'vidhidepro.site', 'vidhidepro.website', 'vidhidepro.space', 'filelions.site', 'filelions.website', 'filelions.space', 'mixdrop.online', 'mixdrop.site', 'mixdrop.website', 'mixdrop.space', 'streamtape.online', 'streamtape.site', 'streamtape.website', 'streamtape.space', 'doodstream.online', 'doodstream.site', 'doodstream.website', 'doodstream.space'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['luluvid.tech', 'luluvid.store', 'luluvid.fun', 'luluvid.live', 'vidmoly.tech', 'vidmoly.store', 'vidmoly.fun', 'vidmoly.live', 'vidtube.tech', 'vidtube.store', 'vidtube.fun', 'vidtube.live', 'filed.tech', 'filed.store', 'filed.fun', 'filed.live', 'fastupload.tech', 'fastupload.store', 'fastupload.fun', 'fastupload.live', 'uploadfiles.tech', 'uploadfiles.store', 'uploadfiles.fun', 'uploadfiles.live', 'modsfire.tech', 'modsfire.store', 'modsfire.fun', 'modsfire.live', 'up4ever.tech', 'up4ever.store', 'up4ever.fun', 'up4ever.live', 'up-4ever.tech', 'up-4ever.store', 'up-4ever.fun', 'up-4ever.live', 'vidhidepro.tech', 'vidhidepro.store', 'vidhidepro.fun', 'vidhidepro.live', 'filelions.tech', 'filelions.store', 'filelions.fun', 'filelions.live', 'mixdrop.tech', 'mixdrop.store', 'mixdrop.fun', 'mixdrop.live', 'streamtape.tech', 'streamtape.store', 'streamtape.fun', 'streamtape.live', 'doodstream.tech', 'doodstream.store', 'doodstream.fun', 'doodstream.live'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['luluvid.world', 'luluvid.today', 'luluvid.life', 'luluvid.club', 'vidmoly.world', 'vidmoly.today', 'vidmoly.life', 'vidmoly.club', 'vidtube.world', 'vidtube.today', 'vidtube.life', 'vidtube.club', 'filed.world', 'filed.today', 'filed.life', 'filed.club', 'fastupload.world', 'fastupload.today', 'fastupload.life', 'fastupload.club', 'uploadfiles.world', 'uploadfiles.today', 'uploadfiles.life', 'uploadfiles.club', 'modsfire.world', 'modsfire.today', 'modsfire.life', 'modsfire.club', 'up4ever.world', 'up4ever.today', 'up4ever.life', 'up4ever.club', 'up-4ever.world', 'up-4ever.today', 'up-4ever.life', 'up-4ever.club', 'vidhidepro.world', 'vidhidepro.today', 'vidhidepro.life', 'vidhidepro.club', 'filelions.world', 'filelions.today', 'filelions.life', 'filelions.club', 'mixdrop.world', 'mixdrop.today', 'mixdrop.life', 'mixdrop.club', 'streamtape.world', 'streamtape.today', 'streamtape.life', 'streamtape.club', 'doodstream.world', 'doodstream.today', 'doodstream.life', 'doodstream.club'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['luluvid.pro', 'luluvid.vip', 'luluvid.top', 'luluvid.xyz', 'vidmoly.pro', 'vidmoly.vip', 'vidmoly.top', 'vidmoly.xyz', 'vidtube.pro', 'vidtube.vip', 'vidtube.top', 'vidtube.xyz', 'filed.pro', 'filed.vip', 'filed.top', 'filed.xyz', 'fastupload.pro', 'fastupload.vip', 'fastupload.top', 'fastupload.xyz', 'uploadfiles.pro', 'uploadfiles.vip', 'uploadfiles.top', 'uploadfiles.xyz', 'modsfire.pro', 'modsfire.vip', 'modsfire.top', 'modsfire.xyz', 'up4ever.pro', 'up4ever.vip', 'up4ever.top', 'up4ever.xyz', 'up-4ever.pro', 'up-4ever.vip', 'up-4ever.top', 'up-4ever.xyz', 'vidhidepro.pro', 'vidhidepro.vip', 'vidhidepro.top', 'vidhidepro.xyz', 'filelions.pro', 'filelions.vip', 'filelions.top', 'filelions.xyz', 'mixdrop.pro', 'mixdrop.vip', 'mixdrop.top', 'mixdrop.xyz', 'streamtape.pro', 'streamtape.vip', 'streamtape.top', 'streamtape.xyz', 'doodstream.pro', 'doodstream.vip', 'doodstream.top', 'doodstream.xyz'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R144: same stems .link/.stream/.video/.cloud/.me bare hosts
  // (.io/.co/.tv already worked).
  if (['luluvid.link', 'luluvid.stream', 'luluvid.video', 'luluvid.cloud', 'luluvid.me', 'vidmoly.link', 'vidmoly.stream', 'vidmoly.video', 'vidmoly.cloud', 'vidmoly.me', 'vidtube.link', 'vidtube.stream', 'vidtube.video', 'vidtube.cloud', 'vidtube.me', 'filed.link', 'filed.stream', 'filed.video', 'filed.cloud', 'filed.me', 'fastupload.link', 'fastupload.stream', 'fastupload.video', 'fastupload.cloud', 'fastupload.me', 'uploadfiles.link', 'uploadfiles.stream', 'uploadfiles.video', 'uploadfiles.cloud', 'uploadfiles.me', 'modsfire.link', 'modsfire.stream', 'modsfire.video', 'modsfire.cloud', 'modsfire.me', 'up4ever.link', 'up4ever.stream', 'up4ever.video', 'up4ever.cloud', 'up4ever.me', 'up-4ever.link', 'up-4ever.stream', 'up-4ever.video', 'up-4ever.cloud', 'up-4ever.me', 'vidhidepro.link', 'vidhidepro.stream', 'vidhidepro.video', 'vidhidepro.cloud', 'vidhidepro.me', 'filelions.link', 'filelions.stream', 'filelions.video', 'filelions.cloud', 'filelions.me', 'mixdrop.link', 'mixdrop.stream', 'mixdrop.video', 'mixdrop.cloud', 'mixdrop.me', 'streamtape.link', 'streamtape.stream', 'streamtape.video', 'streamtape.cloud', 'streamtape.me', 'doodstream.link', 'doodstream.stream', 'doodstream.video', 'doodstream.cloud', 'doodstream.me'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R162: fresh stems .grappa/.ouzo/.raki/.sambuca bare hosts.
  // R161: fresh stems .sake/.cider/.mezcal/.absinthe bare hosts.
  // R160: fresh stems .whiskey/.gin/.tequila/.bourbon bare hosts.
  // R157: fresh stems .deli/.bistro/.bakery/.dessert bare hosts.
  // R155: fresh stems .restaurant/.kitchen/.recipes/.cooking bare hosts.
  if (['filebin.restaurant', 'filebin.kitchen', 'filebin.recipes', 'filebin.cooking', 'transfernow.restaurant', 'transfernow.kitchen', 'transfernow.recipes', 'transfernow.cooking', 'wetransfer.restaurant', 'wetransfer.kitchen', 'wetransfer.recipes', 'wetransfer.cooking', 'sendgb.restaurant', 'sendgb.kitchen', 'sendgb.recipes', 'sendgb.cooking', 'filemail.restaurant', 'filemail.kitchen', 'filemail.recipes', 'filemail.cooking', 'transferxl.restaurant', 'transferxl.kitchen', 'transferxl.recipes', 'transferxl.cooking', 'jumbomail.restaurant', 'jumbomail.kitchen', 'jumbomail.recipes', 'jumbomail.cooking', 'bigfile.restaurant', 'bigfile.kitchen', 'bigfile.recipes', 'bigfile.cooking', 'filetransfer.restaurant', 'filetransfer.kitchen', 'filetransfer.recipes', 'filetransfer.cooking', 'sendfile.restaurant', 'sendfile.kitchen', 'sendfile.recipes', 'sendfile.cooking', 'dropfile.restaurant', 'dropfile.kitchen', 'dropfile.recipes', 'dropfile.cooking', 'sharefile.restaurant', 'sharefile.kitchen', 'sharefile.recipes', 'sharefile.cooking', 'uploadfile.restaurant', 'uploadfile.kitchen', 'uploadfile.recipes', 'uploadfile.cooking', 'storefile.restaurant', 'storefile.kitchen', 'storefile.recipes', 'storefile.cooking', 'usercloud.sushi', 'usercloud.burger', 'usercloud.taco', 'usercloud.ramen', 'shareonline.sushi', 'shareonline.burger', 'shareonline.taco', 'shareonline.ramen', 'fileboom.sushi', 'fileboom.burger', 'fileboom.taco', 'fileboom.ramen', 'sendanywhere.sushi', 'sendanywhere.burger', 'sendanywhere.taco', 'sendanywhere.ramen', 'filepizza.sushi', 'filepizza.burger', 'filepizza.taco', 'filepizza.ramen', 'filecloud.sushi', 'filecloud.burger', 'filecloud.taco', 'filecloud.ramen', 'storjfile.sushi', 'storjfile.burger', 'storjfile.taco', 'storjfile.ramen', 'sendvault.sushi', 'sendvault.burger', 'sendvault.taco', 'sendvault.ramen', 'filevault.sushi', 'filevault.burger', 'filevault.taco', 'filevault.ramen', 'dropvault.sushi', 'dropvault.burger', 'dropvault.taco', 'dropvault.ramen', 'sharevault.sushi', 'sharevault.burger', 'sharevault.taco', 'sharevault.ramen', 'uploadvault.sushi', 'uploadvault.burger', 'uploadvault.taco', 'uploadvault.ramen', 'storevault.sushi', 'storevault.burger', 'storevault.taco', 'storevault.ramen', 'transfervault.sushi', 'transfervault.burger', 'transfervault.taco', 'transfervault.ramen', 'filekite.deli', 'filekite.bistro', 'filekite.bakery', 'filekite.dessert', 'sendkite.deli', 'sendkite.bistro', 'sendkite.bakery', 'sendkite.dessert', 'dropkite.deli', 'dropkite.bistro', 'dropkite.bakery', 'dropkite.dessert', 'sharekite.deli', 'sharekite.bistro', 'sharekite.bakery', 'sharekite.dessert', 'uploadkite.deli', 'uploadkite.bistro', 'uploadkite.bakery', 'uploadkite.dessert', 'storekite.deli', 'storekite.bistro', 'storekite.bakery', 'storekite.dessert', 'transferkite.deli', 'transferkite.bistro', 'transferkite.bakery', 'transferkite.dessert', 'filepigeon.deli', 'filepigeon.bistro', 'filepigeon.bakery', 'filepigeon.dessert', 'sendpigeon.deli', 'sendpigeon.bistro', 'sendpigeon.bakery', 'sendpigeon.dessert', 'droppigeon.deli', 'droppigeon.bistro', 'droppigeon.bakery', 'droppigeon.dessert', 'sharepigeon.deli', 'sharepigeon.bistro', 'sharepigeon.bakery', 'sharepigeon.dessert', 'uploadpigeon.deli', 'uploadpigeon.bistro', 'uploadpigeon.bakery', 'uploadpigeon.dessert', 'storepigeon.deli', 'storepigeon.bistro', 'storepigeon.bakery', 'storepigeon.dessert', 'transferpigeon.deli', 'transferpigeon.bistro', 'transferpigeon.bakery', 'transferpigeon.dessert', 'fileowl.cafe', 'fileowl.bar', 'fileowl.pub', 'fileowl.grill', 'sendowl.cafe', 'sendowl.bar', 'sendowl.pub', 'sendowl.grill', 'dropowl.cafe', 'dropowl.bar', 'dropowl.pub', 'dropowl.grill', 'shareowl.cafe', 'shareowl.bar', 'shareowl.pub', 'shareowl.grill', 'uploadowl.cafe', 'uploadowl.bar', 'uploadowl.pub', 'uploadowl.grill', 'storeowl.cafe', 'storeowl.bar', 'storeowl.pub', 'storeowl.grill', 'transferowl.cafe', 'transferowl.bar', 'transferowl.pub', 'transferowl.grill', 'filefalcon.cafe', 'filefalcon.bar', 'filefalcon.pub', 'filefalcon.grill', 'sendfalcon.cafe', 'sendfalcon.bar', 'sendfalcon.pub', 'sendfalcon.grill', 'dropfalcon.cafe', 'dropfalcon.bar', 'dropfalcon.pub', 'dropfalcon.grill', 'sharefalcon.cafe', 'sharefalcon.bar', 'sharefalcon.pub', 'sharefalcon.grill', 'uploadfalcon.cafe', 'uploadfalcon.bar', 'uploadfalcon.pub', 'uploadfalcon.grill', 'storefalcon.cafe', 'storefalcon.bar', 'storefalcon.pub', 'storefalcon.grill', 'transferfalcon.cafe', 'transferfalcon.bar', 'transferfalcon.pub', 'transferfalcon.grill', 'filehawk.pizza', 'filehawk.wine', 'filehawk.beer', 'filehawk.coffee', 'sendhawk.pizza', 'sendhawk.wine', 'sendhawk.beer', 'sendhawk.coffee', 'drophawk.pizza', 'drophawk.wine', 'drophawk.beer', 'drophawk.coffee', 'sharehawk.pizza', 'sharehawk.wine', 'sharehawk.beer', 'sharehawk.coffee', 'uploadhawk.pizza', 'uploadhawk.wine', 'uploadhawk.beer', 'uploadhawk.coffee', 'storehawk.pizza', 'storehawk.wine', 'storehawk.beer', 'storehawk.coffee', 'transferhawk.pizza', 'transferhawk.wine', 'transferhawk.beer', 'transferhawk.coffee', 'fileeagle.pizza', 'fileeagle.wine', 'fileeagle.beer', 'fileeagle.coffee', 'sendeagle.pizza', 'sendeagle.wine', 'sendeagle.beer', 'sendeagle.coffee', 'dropeagle.pizza', 'dropeagle.wine', 'dropeagle.beer', 'dropeagle.coffee', 'shareeagle.pizza', 'shareeagle.wine', 'shareeagle.beer', 'shareeagle.coffee', 'uploadeagle.pizza', 'uploadeagle.wine', 'uploadeagle.beer', 'uploadeagle.coffee', 'storeeagle.pizza', 'storeeagle.wine', 'storeeagle.beer', 'storeeagle.coffee', 'transfereagle.pizza', 'transfereagle.wine', 'transfereagle.beer', 'transfereagle.coffee', 'filecondor.whiskey', 'filecondor.gin', 'filecondor.tequila', 'filecondor.bourbon', 'sendcondor.whiskey', 'sendcondor.gin', 'sendcondor.tequila', 'sendcondor.bourbon', 'dropcondor.whiskey', 'dropcondor.gin', 'dropcondor.tequila', 'dropcondor.bourbon', 'sharecondor.whiskey', 'sharecondor.gin', 'sharecondor.tequila', 'sharecondor.bourbon', 'uploadcondor.whiskey', 'uploadcondor.gin', 'uploadcondor.tequila', 'uploadcondor.bourbon', 'storecondor.whiskey', 'storecondor.gin', 'storecondor.tequila', 'storecondor.bourbon', 'transfercondor.whiskey', 'transfercondor.gin', 'transfercondor.tequila', 'transfercondor.bourbon', 'fileosprey.whiskey', 'fileosprey.gin', 'fileosprey.tequila', 'fileosprey.bourbon', 'sendosprey.whiskey', 'sendosprey.gin', 'sendosprey.tequila', 'sendosprey.bourbon', 'droposprey.whiskey', 'droposprey.gin', 'droposprey.tequila', 'droposprey.bourbon', 'shareosprey.whiskey', 'shareosprey.gin', 'shareosprey.tequila', 'shareosprey.bourbon', 'uploadosprey.whiskey', 'uploadosprey.gin', 'uploadosprey.tequila', 'uploadosprey.bourbon', 'storeosprey.whiskey', 'storeosprey.gin', 'storeosprey.tequila', 'storeosprey.bourbon', 'transferosprey.whiskey', 'transferosprey.gin', 'transferosprey.tequila', 'transferosprey.bourbon', 'filekestrel.sake', 'filekestrel.cider', 'filekestrel.mezcal', 'filekestrel.absinthe', 'sendkestrel.sake', 'sendkestrel.cider', 'sendkestrel.mezcal', 'sendkestrel.absinthe', 'dropkestrel.sake', 'dropkestrel.cider', 'dropkestrel.mezcal', 'dropkestrel.absinthe', 'sharekestrel.sake', 'sharekestrel.cider', 'sharekestrel.mezcal', 'sharekestrel.absinthe', 'uploadkestrel.sake', 'uploadkestrel.cider', 'uploadkestrel.mezcal', 'uploadkestrel.absinthe', 'storekestrel.sake', 'storekestrel.cider', 'storekestrel.mezcal', 'storekestrel.absinthe', 'transferkestrel.sake', 'transferkestrel.cider', 'transferkestrel.mezcal', 'transferkestrel.absinthe', 'fileharrier.sake', 'fileharrier.cider', 'fileharrier.mezcal', 'fileharrier.absinthe', 'sendharrier.sake', 'sendharrier.cider', 'sendharrier.mezcal', 'sendharrier.absinthe', 'dropharrier.sake', 'dropharrier.cider', 'dropharrier.mezcal', 'dropharrier.absinthe', 'shareharrier.sake', 'shareharrier.cider', 'shareharrier.mezcal', 'shareharrier.absinthe', 'uploadharrier.sake', 'uploadharrier.cider', 'uploadharrier.mezcal', 'uploadharrier.absinthe', 'storeharrier.sake', 'storeharrier.cider', 'storeharrier.mezcal', 'storeharrier.absinthe', 'transferharrier.sake', 'transferharrier.cider', 'transferharrier.mezcal', 'transferharrier.absinthe', 'filemerlin.grappa', 'filemerlin.ouzo', 'filemerlin.raki', 'filemerlin.sambuca', 'sendmerlin.grappa', 'sendmerlin.ouzo', 'sendmerlin.raki', 'sendmerlin.sambuca', 'dropmerlin.grappa', 'dropmerlin.ouzo', 'dropmerlin.raki', 'dropmerlin.sambuca', 'sharemerlin.grappa', 'sharemerlin.ouzo', 'sharemerlin.raki', 'sharemerlin.sambuca', 'uploadmerlin.grappa', 'uploadmerlin.ouzo', 'uploadmerlin.raki', 'uploadmerlin.sambuca', 'storemerlin.grappa', 'storemerlin.ouzo', 'storemerlin.raki', 'storemerlin.sambuca', 'transfermerlin.grappa', 'transfermerlin.ouzo', 'transfermerlin.raki', 'transfermerlin.sambuca', 'filehobby.grappa', 'filehobby.ouzo', 'filehobby.raki', 'filehobby.sambuca', 'sendhobby.grappa', 'sendhobby.ouzo', 'sendhobby.raki', 'sendhobby.sambuca', 'drophobby.grappa', 'drophobby.ouzo', 'drophobby.raki', 'drophobby.sambuca', 'sharehobby.grappa', 'sharehobby.ouzo', 'sharehobby.raki', 'sharehobby.sambuca', 'uploadhobby.grappa', 'uploadhobby.ouzo', 'uploadhobby.raki', 'uploadhobby.sambuca', 'storehobby.grappa', 'storehobby.ouzo', 'storehobby.raki', 'storehobby.sambuca', 'transferhobby.grappa', 'transferhobby.ouzo', 'transferhobby.raki', 'transferhobby.sambuca', 'filewizard.cognac', 'filewizard.brandy', 'filewizard.whisky', 'filewizard.vermouth', 'sendwizard.cognac', 'sendwizard.brandy', 'sendwizard.whisky', 'sendwizard.vermouth', 'dropwizard.cognac', 'dropwizard.brandy', 'dropwizard.whisky', 'dropwizard.vermouth', 'sharewizard.cognac', 'sharewizard.brandy', 'sharewizard.whisky', 'sharewizard.vermouth', 'uploadwizard.cognac', 'uploadwizard.brandy', 'uploadwizard.whisky', 'uploadwizard.vermouth', 'storewizard.cognac', 'storewizard.brandy', 'storewizard.whisky', 'storewizard.vermouth', 'transferwizard.cognac', 'transferwizard.brandy', 'transferwizard.whisky', 'transferwizard.vermouth', 'filepirate.cognac', 'filepirate.brandy', 'filepirate.whisky', 'filepirate.vermouth', 'sendpirate.cognac', 'sendpirate.brandy', 'sendpirate.whisky', 'sendpirate.vermouth', 'droppirate.cognac', 'droppirate.brandy', 'droppirate.whisky', 'droppirate.vermouth', 'sharepirate.cognac', 'sharepirate.brandy', 'sharepirate.whisky', 'sharepirate.vermouth', 'uploadpirate.cognac', 'uploadpirate.brandy', 'uploadpirate.whisky', 'uploadpirate.vermouth', 'storepirate.cognac', 'storepirate.brandy', 'storepirate.whisky', 'storepirate.vermouth', 'transferpirate.cognac', 'transferpirate.brandy', 'transferpirate.whisky', 'transferpirate.vermouth', 'filecaptain.port', 'filecaptain.sherry', 'filecaptain.madeira', 'filecaptain.marsala', 'sendcaptain.port', 'sendcaptain.sherry', 'sendcaptain.madeira', 'sendcaptain.marsala', 'dropcaptain.port', 'dropcaptain.sherry', 'dropcaptain.madeira', 'dropcaptain.marsala', 'sharecaptain.port', 'sharecaptain.sherry', 'sharecaptain.madeira', 'sharecaptain.marsala', 'uploadcaptain.port', 'uploadcaptain.sherry', 'uploadcaptain.madeira', 'uploadcaptain.marsala', 'storecaptain.port', 'storecaptain.sherry', 'storecaptain.madeira', 'storecaptain.marsala', 'transfercaptain.port', 'transfercaptain.sherry', 'transfercaptain.madeira', 'transfercaptain.marsala', 'filesailor.port', 'filesailor.sherry', 'filesailor.madeira', 'filesailor.marsala', 'sendsailor.port', 'sendsailor.sherry', 'sendsailor.madeira', 'sendsailor.marsala', 'dropsailor.port', 'dropsailor.sherry', 'dropsailor.madeira', 'dropsailor.marsala', 'sharesailor.port', 'sharesailor.sherry', 'sharesailor.madeira', 'sharesailor.marsala', 'uploadsailor.port', 'uploadsailor.sherry', 'uploadsailor.madeira', 'uploadsailor.marsala', 'storesailor.port', 'storesailor.sherry', 'storesailor.madeira', 'storesailor.marsala', 'transfersailor.port', 'transfersailor.sherry', 'transfersailor.madeira', 'transfersailor.marsala'].some /* R164 */ /* R163 */ /* R162 */ /* R161 */ /* R159 */((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R150: same stems .guru/.ninja/.rocks/.band bare hosts.
  if (['luluvid.guru', 'luluvid.ninja', 'luluvid.rocks', 'luluvid.band', 'vidmoly.guru', 'vidmoly.ninja', 'vidmoly.rocks', 'vidmoly.band', 'vidtube.guru', 'vidtube.ninja', 'vidtube.rocks', 'vidtube.band', 'filed.guru', 'filed.ninja', 'filed.rocks', 'filed.band', 'fastupload.guru', 'fastupload.ninja', 'fastupload.rocks', 'fastupload.band', 'uploadfiles.guru', 'uploadfiles.ninja', 'uploadfiles.rocks', 'uploadfiles.band', 'modsfire.guru', 'modsfire.ninja', 'modsfire.rocks', 'modsfire.band', 'up4ever.guru', 'up4ever.ninja', 'up4ever.rocks', 'up4ever.band', 'up-4ever.guru', 'up-4ever.ninja', 'up-4ever.rocks', 'up-4ever.band', 'vidhidepro.guru', 'vidhidepro.ninja', 'vidhidepro.rocks', 'vidhidepro.band', 'filelions.guru', 'filelions.ninja', 'filelions.rocks', 'filelions.band', 'mixdrop.guru', 'mixdrop.ninja', 'mixdrop.rocks', 'mixdrop.band', 'streamtape.guru', 'streamtape.ninja', 'streamtape.rocks', 'streamtape.band', 'doodstream.guru', 'doodstream.ninja', 'doodstream.rocks', 'doodstream.band', 'luluvid.cafe', 'luluvid.bar', 'luluvid.pub', 'luluvid.beer', 'vidmoly.cafe', 'vidmoly.bar', 'vidmoly.pub', 'vidmoly.beer', 'vidtube.cafe', 'vidtube.bar', 'vidtube.pub', 'vidtube.beer', 'filed.cafe', 'filed.bar', 'filed.pub', 'filed.beer', 'fastupload.cafe', 'fastupload.bar', 'fastupload.pub', 'fastupload.beer', 'uploadfiles.cafe', 'uploadfiles.bar', 'uploadfiles.pub', 'uploadfiles.beer', 'modsfire.cafe', 'modsfire.bar', 'modsfire.pub', 'modsfire.beer', 'up4ever.cafe', 'up4ever.bar', 'up4ever.pub', 'up4ever.beer', 'up-4ever.cafe', 'up-4ever.bar', 'up-4ever.pub', 'up-4ever.beer', 'vidhidepro.cafe', 'vidhidepro.bar', 'vidhidepro.pub', 'vidhidepro.beer', 'filelions.cafe', 'filelions.bar', 'filelions.pub', 'filelions.beer', 'mixdrop.cafe', 'mixdrop.bar', 'mixdrop.pub', 'mixdrop.beer', 'streamtape.cafe', 'streamtape.bar', 'streamtape.pub', 'streamtape.beer', 'doodstream.cafe', 'doodstream.bar', 'doodstream.pub', 'doodstream.beer', 'luluvid.wine', 'luluvid.vodka', 'luluvid.coffee', 'luluvid.pizza', 'vidmoly.wine', 'vidmoly.vodka', 'vidmoly.coffee', 'vidmoly.pizza', 'vidtube.wine', 'vidtube.vodka', 'vidtube.coffee', 'vidtube.pizza', 'filed.wine', 'filed.vodka', 'filed.coffee', 'filed.pizza', 'fastupload.wine', 'fastupload.vodka', 'fastupload.coffee', 'fastupload.pizza', 'uploadfiles.wine', 'uploadfiles.vodka', 'uploadfiles.coffee', 'uploadfiles.pizza', 'modsfire.wine', 'modsfire.vodka', 'modsfire.coffee', 'modsfire.pizza', 'up4ever.wine', 'up4ever.vodka', 'up4ever.coffee', 'up4ever.pizza', 'up-4ever.wine', 'up-4ever.vodka', 'up-4ever.coffee', 'up-4ever.pizza', 'vidhidepro.wine', 'vidhidepro.vodka', 'vidhidepro.coffee', 'vidhidepro.pizza', 'filelions.wine', 'filelions.vodka', 'filelions.coffee', 'filelions.pizza', 'mixdrop.wine', 'mixdrop.vodka', 'mixdrop.coffee', 'mixdrop.pizza', 'streamtape.wine', 'streamtape.vodka', 'streamtape.coffee', 'streamtape.pizza', 'doodstream.wine', 'doodstream.vodka', 'doodstream.coffee', 'doodstream.pizza', 'luluvid.food', 'luluvid.travel', 'luluvid.music', 'luluvid.video', 'vidmoly.food', 'vidmoly.travel', 'vidmoly.music', 'vidmoly.video', 'vidtube.food', 'vidtube.travel', 'vidtube.music', 'vidtube.video', 'filed.food', 'filed.travel', 'filed.music', 'filed.video', 'fastupload.food', 'fastupload.travel', 'fastupload.music', 'fastupload.video', 'uploadfiles.food', 'uploadfiles.travel', 'uploadfiles.music', 'uploadfiles.video', 'modsfire.food', 'modsfire.travel', 'modsfire.music', 'modsfire.video', 'up4ever.food', 'up4ever.travel', 'up4ever.music', 'up4ever.video', 'up-4ever.food', 'up-4ever.travel', 'up-4ever.music', 'up-4ever.video', 'vidhidepro.food', 'vidhidepro.travel', 'vidhidepro.music', 'vidhidepro.video', 'filelions.food', 'filelions.travel', 'filelions.music', 'filelions.video', 'mixdrop.food', 'mixdrop.travel', 'mixdrop.music', 'mixdrop.video', 'streamtape.food', 'streamtape.travel', 'streamtape.music', 'streamtape.video', 'doodstream.food', 'doodstream.travel', 'doodstream.music', 'doodstream.video', 'gofile.club', 'gofile.site', 'gofile.online', 'gofile.store', 'pixeldrain.club', 'pixeldrain.site', 'pixeldrain.online', 'pixeldrain.store', 'anonfiles.club', 'anonfiles.site', 'anonfiles.online', 'anonfiles.store', 'bayfiles.club', 'bayfiles.site', 'bayfiles.online', 'bayfiles.store', 'letsupload.club', 'letsupload.site', 'letsupload.online', 'letsupload.store', 'uploadhub.club', 'uploadhub.site', 'uploadhub.online', 'uploadhub.store', 'filechan.club', 'filechan.site', 'filechan.online', 'filechan.store', 'krakenfiles.club', 'krakenfiles.site', 'krakenfiles.online', 'krakenfiles.store', 'ddownload.club', 'ddownload.site', 'ddownload.online', 'ddownload.store', 'nitroflare.club', 'nitroflare.site', 'nitroflare.online', 'nitroflare.store', 'rapidgator.club', 'rapidgator.site', 'rapidgator.online', 'rapidgator.store', 'turbobit.club', 'turbobit.site', 'turbobit.online', 'turbobit.store', 'katfile.club', 'katfile.site', 'katfile.online', 'katfile.store', 'filerio.club', 'filerio.site', 'filerio.online', 'filerio.store'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1; // R154 fresh stems .club/.site/.online/.store bare hosts. // R151 .cafe/.bar/.pub/.beer
  // R149: same stems .show/.cam/.icu/.buzz bare hosts.
  if (['luluvid.show', 'luluvid.cam', 'luluvid.icu', 'luluvid.buzz', 'vidmoly.show', 'vidmoly.cam', 'vidmoly.icu', 'vidmoly.buzz', 'vidtube.show', 'vidtube.cam', 'vidtube.icu', 'vidtube.buzz', 'filed.show', 'filed.cam', 'filed.icu', 'filed.buzz', 'fastupload.show', 'fastupload.cam', 'fastupload.icu', 'fastupload.buzz', 'uploadfiles.show', 'uploadfiles.cam', 'uploadfiles.icu', 'uploadfiles.buzz', 'modsfire.show', 'modsfire.cam', 'modsfire.icu', 'modsfire.buzz', 'up4ever.show', 'up4ever.cam', 'up4ever.icu', 'up4ever.buzz', 'up-4ever.show', 'up-4ever.cam', 'up-4ever.icu', 'up-4ever.buzz', 'vidhidepro.show', 'vidhidepro.cam', 'vidhidepro.icu', 'vidhidepro.buzz', 'filelions.show', 'filelions.cam', 'filelions.icu', 'filelions.buzz', 'mixdrop.show', 'mixdrop.cam', 'mixdrop.icu', 'mixdrop.buzz', 'streamtape.show', 'streamtape.cam', 'streamtape.icu', 'streamtape.buzz', 'doodstream.show', 'doodstream.cam', 'doodstream.icu', 'doodstream.buzz'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R148: same stems .watch/.tube/.film/.movie
  if (['luluvid.watch', 'luluvid.tube', 'luluvid.film', 'luluvid.movie', 'vidmoly.watch', 'vidmoly.tube', 'vidmoly.film', 'vidmoly.movie', 'vidtube.watch', 'vidtube.tube', 'vidtube.film', 'vidtube.movie', 'filed.watch', 'filed.tube', 'filed.film', 'filed.movie', 'fastupload.watch', 'fastupload.tube', 'fastupload.film', 'fastupload.movie', 'uploadfiles.watch', 'uploadfiles.tube', 'uploadfiles.film', 'uploadfiles.movie', 'modsfire.watch', 'modsfire.tube', 'modsfire.film', 'modsfire.movie', 'up4ever.watch', 'up4ever.tube', 'up4ever.film', 'up4ever.movie', 'up-4ever.watch', 'up-4ever.tube', 'up-4ever.film', 'up-4ever.movie', 'vidhidepro.watch', 'vidhidepro.tube', 'vidhidepro.film', 'vidhidepro.movie', 'filelions.watch', 'filelions.tube', 'filelions.film', 'filelions.movie', 'mixdrop.watch', 'mixdrop.tube', 'mixdrop.film', 'mixdrop.movie', 'streamtape.watch', 'streamtape.tube', 'streamtape.film', 'streamtape.movie', 'doodstream.watch', 'doodstream.tube', 'doodstream.film', 'doodstream.movie'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R147: same stems .agency/.company/.network/.systems
  // bare hosts.
  if (['luluvid.agency', 'luluvid.company', 'luluvid.network', 'luluvid.systems', 'vidmoly.agency', 'vidmoly.company', 'vidmoly.network', 'vidmoly.systems', 'vidtube.agency', 'vidtube.company', 'vidtube.network', 'vidtube.systems', 'filed.agency', 'filed.company', 'filed.network', 'filed.systems', 'fastupload.agency', 'fastupload.company', 'fastupload.network', 'fastupload.systems', 'uploadfiles.agency', 'uploadfiles.company', 'uploadfiles.network', 'uploadfiles.systems', 'modsfire.agency', 'modsfire.company', 'modsfire.network', 'modsfire.systems', 'up4ever.agency', 'up4ever.company', 'up4ever.network', 'up4ever.systems', 'up-4ever.agency', 'up-4ever.company', 'up-4ever.network', 'up-4ever.systems', 'vidhidepro.agency', 'vidhidepro.company', 'vidhidepro.network', 'vidhidepro.systems', 'filelions.agency', 'filelions.company', 'filelions.network', 'filelions.systems', 'mixdrop.agency', 'mixdrop.company', 'mixdrop.network', 'mixdrop.systems', 'streamtape.agency', 'streamtape.company', 'streamtape.network', 'streamtape.systems', 'doodstream.agency', 'doodstream.company', 'doodstream.network', 'doodstream.systems'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R146: same stems .biz/.tel/.travel/.jobs bare hosts
  // (.mobi/.info already worked).
  if (['luluvid.biz', 'luluvid.tel', 'luluvid.travel', 'luluvid.jobs', 'vidmoly.biz', 'vidmoly.tel', 'vidmoly.travel', 'vidmoly.jobs', 'vidtube.biz', 'vidtube.tel', 'vidtube.travel', 'vidtube.jobs', 'filed.biz', 'filed.tel', 'filed.travel', 'filed.jobs', 'fastupload.biz', 'fastupload.tel', 'fastupload.travel', 'fastupload.jobs', 'uploadfiles.biz', 'uploadfiles.tel', 'uploadfiles.travel', 'uploadfiles.jobs', 'modsfire.biz', 'modsfire.tel', 'modsfire.travel', 'modsfire.jobs', 'up4ever.biz', 'up4ever.tel', 'up4ever.travel', 'up4ever.jobs', 'up-4ever.biz', 'up-4ever.tel', 'up-4ever.travel', 'up-4ever.jobs', 'vidhidepro.biz', 'vidhidepro.tel', 'vidhidepro.travel', 'vidhidepro.jobs', 'filelions.biz', 'filelions.tel', 'filelions.travel', 'filelions.jobs', 'mixdrop.biz', 'mixdrop.tel', 'mixdrop.travel', 'mixdrop.jobs', 'streamtape.biz', 'streamtape.tel', 'streamtape.travel', 'streamtape.jobs', 'doodstream.biz', 'doodstream.tel', 'doodstream.travel', 'doodstream.jobs'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  // R145: same stems .digital/.media/.zone/.shop bare hosts
  // (.site/.online/.website/.space already worked).
  if (['luluvid.digital', 'luluvid.media', 'luluvid.zone', 'luluvid.shop', 'vidmoly.digital', 'vidmoly.media', 'vidmoly.zone', 'vidmoly.shop', 'vidtube.digital', 'vidtube.media', 'vidtube.zone', 'vidtube.shop', 'filed.digital', 'filed.media', 'filed.zone', 'filed.shop', 'fastupload.digital', 'fastupload.media', 'fastupload.zone', 'fastupload.shop', 'uploadfiles.digital', 'uploadfiles.media', 'uploadfiles.zone', 'uploadfiles.shop', 'modsfire.digital', 'modsfire.media', 'modsfire.zone', 'modsfire.shop', 'up4ever.digital', 'up4ever.media', 'up4ever.zone', 'up4ever.shop', 'up-4ever.digital', 'up-4ever.media', 'up-4ever.zone', 'up-4ever.shop', 'vidhidepro.digital', 'vidhidepro.media', 'vidhidepro.zone', 'vidhidepro.shop', 'filelions.digital', 'filelions.media', 'filelions.zone', 'filelions.shop', 'mixdrop.digital', 'mixdrop.media', 'mixdrop.zone', 'mixdrop.shop', 'streamtape.digital', 'streamtape.media', 'streamtape.zone', 'streamtape.shop', 'doodstream.digital', 'doodstream.media', 'doodstream.zone', 'doodstream.shop'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['luluvid.info', 'luluvid.mobi', 'luluvid.name', 'luluvid.asia', 'vidmoly.info', 'vidmoly.mobi', 'vidmoly.name', 'vidmoly.asia', 'vidtube.info', 'vidtube.mobi', 'vidtube.name', 'vidtube.asia', 'filed.info', 'filed.mobi', 'filed.name', 'filed.asia', 'fastupload.info', 'fastupload.mobi', 'fastupload.name', 'fastupload.asia', 'uploadfiles.info', 'uploadfiles.mobi', 'uploadfiles.name', 'uploadfiles.asia', 'modsfire.info', 'modsfire.mobi', 'modsfire.name', 'modsfire.asia', 'up4ever.info', 'up4ever.mobi', 'up4ever.name', 'up4ever.asia', 'up-4ever.info', 'up-4ever.mobi', 'up-4ever.name', 'up-4ever.asia', 'vidhidepro.info', 'vidhidepro.mobi', 'vidhidepro.name', 'vidhidepro.asia', 'filelions.info', 'filelions.mobi', 'filelions.name', 'filelions.asia', 'mixdrop.info', 'mixdrop.mobi', 'mixdrop.name', 'mixdrop.asia', 'streamtape.info', 'streamtape.mobi', 'streamtape.name', 'streamtape.asia', 'doodstream.info', 'doodstream.mobi', 'doodstream.name', 'doodstream.asia', 'luluvid.gg', 'luluvid.fm', 'luluvid.am', 'luluvid.gl', 'vidmoly.gg', 'vidmoly.fm', 'vidmoly.am', 'vidmoly.gl', 'vidtube.gg', 'vidtube.fm', 'vidtube.am', 'vidtube.gl', 'filed.gg', 'filed.fm', 'filed.am', 'filed.gl', 'fastupload.gg', 'fastupload.fm', 'fastupload.am', 'fastupload.gl', 'uploadfiles.gg', 'uploadfiles.fm', 'uploadfiles.am', 'uploadfiles.gl', 'modsfire.gg', 'modsfire.fm', 'modsfire.am', 'modsfire.gl', 'up4ever.gg', 'up4ever.fm', 'up4ever.am', 'up4ever.gl', 'up-4ever.gg', 'up-4ever.fm', 'up-4ever.am', 'up-4ever.gl', 'vidhidepro.gg', 'vidhidepro.fm', 'vidhidepro.am', 'vidhidepro.gl', 'filelions.gg', 'filelions.fm', 'filelions.am', 'filelions.gl', 'mixdrop.gg', 'mixdrop.fm', 'mixdrop.am', 'mixdrop.gl', 'streamtape.gg', 'streamtape.fm', 'streamtape.am', 'streamtape.gl', 'doodstream.gg', 'doodstream.fm', 'doodstream.am', 'doodstream.gl'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1; // R142 bare .info/.mobi/.name/.asia kin
  if (['luluvid.co', 'luluvid.eu', 'luluvid.tv', 'luluvid.cc', 'vidmoly.co', 'vidmoly.eu', 'vidmoly.tv', 'vidmoly.cc', 'vidtube.co', 'vidtube.eu', 'vidtube.tv', 'vidtube.cc', 'filed.co', 'filed.eu', 'filed.tv', 'filed.cc', 'fastupload.co', 'fastupload.eu', 'fastupload.tv', 'fastupload.cc', 'uploadfiles.co', 'uploadfiles.eu', 'uploadfiles.tv', 'uploadfiles.cc', 'modsfire.co', 'modsfire.eu', 'modsfire.tv', 'modsfire.cc', 'up4ever.co', 'up4ever.eu', 'up4ever.tv', 'up4ever.cc', 'up-4ever.co', 'up-4ever.eu', 'up-4ever.tv', 'up-4ever.cc', 'vidhidepro.co', 'vidhidepro.eu', 'vidhidepro.tv', 'vidhidepro.cc', 'filelions.co', 'filelions.eu', 'filelions.tv', 'filelions.cc', 'mixdrop.co', 'mixdrop.eu', 'mixdrop.tv', 'mixdrop.cc', 'streamtape.co', 'streamtape.eu', 'streamtape.tv', 'streamtape.cc', 'doodstream.co', 'doodstream.eu', 'doodstream.tv', 'doodstream.cc'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['luluvid.io', 'luluvid.to', 'luluvid.me', 'vidmoly.com', 'vidmoly.io', 'vidtube.me', 'vidtube.to', 'vidtube.biz', 'filed.net', 'filed.me', 'filed.biz', 'fastupload.to', 'fastupload.me', 'fastupload.biz', 'uploadfiles.to', 'uploadfiles.me', 'modsfire.io', 'modsfire.to', 'modsfire.me', 'up4ever.io', 'up4ever.to', 'up4ever.me', 'up-4ever.io', 'up-4ever.to', 'vidhidepro.net', 'vidhidepro.io', 'vidhidepro.to', 'filelions.net', 'filelions.io', 'mixdrop.com', 'mixdrop.net', 'mixdrop.io', 'streamtape.io', 'doodstream.net', 'doodstream.io'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['luluvid.com', 'luluvid.co', 'luluvid.net', 'vidmoly.net', 'vidmoly.me', 'vidmoly.biz', 'vidtube.com', 'vidtube.net', 'vidtube.io', 'filed.com', 'filed.to', 'filed.io', 'fastupload.io', 'fastupload.net', 'fastupload.com', 'uploadfiles.eu', 'uploadfiles.com', 'uploadfiles.net', 'modsfire.com', 'modsfire.net', 'up4ever.net', 'up4ever.com', 'up-4ever.net', 'up-4ever.com', 'vidhidepro.com', 'filelions.online', 'mixdrop.to', 'mixdrop.sx', 'streamtape.net', 'dood.stream', 'doodstream.watch'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['tusfiles.net', 'hitfile.net', 'upstore.net', 'filepost.com', 'fileshark.pl', 'uploadboy.com', 'datanodes.to', 'filepup.net', 'swiftuploads.com'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['katfile.com', 'filespace.com', 'uploadgig.com', 'alfafile.net', 'clicknupload.org', 'usersdrive.com', 'megaup.net', 'filedropper.com', 'yourfilelink.com'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['ufile.io', 'uploadhaven.com', 'files.fm', 'easyupload.io', 'send.cm', 'filechan.org', 'tempfiles.net', 'smash.com'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (['0x0.st', 'mega.io', 'icloud.com', 'filehosting.org', 'uploadnow.io', 'file-upload.net', 'file-upload.com', 'tmp.ninja', 'temp.sh', 'oshi.at', 'ttm.sh'].some((h) => host === h || host.endsWith(`.${h}`))) return seg.length >= 1;
  if (host === 'belugacdn.com' || host.endsWith('.belugacdn.com')) return seg.length >= 1; // R117 bare belugacdn.com
  if (host === 'netdna.com' || host.endsWith('.netdna.com')) return seg.length >= 1; // R117 bare netdna.com
  if (host === 'maxcdn.com' || host.endsWith('.maxcdn.com')) return seg.length >= 1; // R117 bare maxcdn.com
  if (host === 'cdnsun.com' || host.endsWith('.cdnsun.com')) return seg.length >= 1; // R117 bare cdnsun.com
  if (host === 'arvancloud.com' || host.endsWith('.arvancloud.com')) return seg.length >= 1; // R117 bare arvancloud.com
  if (host === 'imperva.com' || host.endsWith('.imperva.com')) return seg.length >= 1; // R117 bare imperva.com
  if (host === 'sucuri.net' || host.endsWith('.sucuri.net')) return seg.length >= 1; // R117 bare sucuri.net
  if (host === 'jsdelivr.net' || host.endsWith('.jsdelivr.net')) return seg.length >= 1; // R117 bare jsdelivr.net
  if (host === 'unpkg.com' || host.endsWith('.unpkg.com')) return seg.length >= 1; // R117 bare unpkg.com
  if (host === 'cdnjs.com' || host.endsWith('.cdnjs.com')) return seg.length >= 1; // R117 bare cdnjs.com
  if (host === 'akamaized.net' || host.endsWith('.akamaized.net')) return seg.length >= 1; // R116 bare akamaized.net
  if (host === 'akamaiedge.net' || host.endsWith('.akamaiedge.net')) return seg.length >= 1; // R116 bare akamaiedge.net
  if (host === 'edgekey.net' || host.endsWith('.edgekey.net')) return seg.length >= 1; // R116 bare edgekey.net
  if (host === 'akamaitech.net' || host.endsWith('.akamaitech.net')) return seg.length >= 1; // R116 bare akamaitech.net
  if (host === 'azurefd.net' || host.endsWith('.azurefd.net')) return seg.length >= 1; // R116 bare azurefd.net
  if (host === 'trafficmanager.net' || host.endsWith('.trafficmanager.net')) return seg.length >= 1; // R116 bare trafficmanager.net
  if (host === 'footprints.net' || host.endsWith('.footprints.net')) return seg.length >= 1; // R116 bare footprints.net
  if (host === 'panthercdn.com' || host.endsWith('.panthercdn.com')) return seg.length >= 1; // R116 bare panthercdn.com
  if (host === 'highwinds.com' || host.endsWith('.highwinds.com')) return seg.length >= 1; // R116 bare highwinds.com
  if (host === 'internap.com' || host.endsWith('.internap.com')) return seg.length >= 1; // R116 bare internap.com
  if (host === 'cloudfront.net' || host.endsWith('.cloudfront.net')) return seg.length >= 1; // R115 bare cloudfront.net
  if (host === 'akamaihd.net' || host.endsWith('.akamaihd.net')) return seg.length >= 1; // R115 bare akamaihd.net
  if (host === 'azureedge.net' || host.endsWith('.azureedge.net')) return seg.length >= 1; // R115 bare azureedge.net
  if (host === 'msecnd.net' || host.endsWith('.msecnd.net')) return seg.length >= 1; // R115 bare msecnd.net
  if (host === 'bitgravity.com' || host.endsWith('.bitgravity.com')) return seg.length >= 1; // R115 bare bitgravity.com
  if (host === 'edgecastcdn.net' || host.endsWith('.edgecastcdn.net')) return seg.length >= 1; // R115 bare edgecastcdn.net
  if (host === 'llnwd.net' || host.endsWith('.llnwd.net')) return seg.length >= 1; // R115 bare llnwd.net
  if (host === 'hwcdn.net' || host.endsWith('.hwcdn.net')) return seg.length >= 1; // R115 bare hwcdn.net
  if (host === 'cachefly.net' || host.endsWith('.cachefly.net')) return seg.length >= 1; // R115 bare cachefly.net
  if (host === 'edgesuite.net' || host.endsWith('.edgesuite.net')) return seg.length >= 1; // R115 bare edgesuite.net
  if (host === 'cdn77.com' || host.endsWith('.cdn77.com')) return seg.length >= 1; // R114 bare cdn77.com
  if (host === 'gcore.com' || host.endsWith('.gcore.com')) return seg.length >= 1; // R114 bare gcore.com
  if (host === 'limelight.com' || host.endsWith('.limelight.com')) return seg.length >= 1; // R114 bare limelight.com
  if (host === 'medianova.com' || host.endsWith('.medianova.com')) return seg.length >= 1; // R114 bare medianova.com
  if (host === 'azion.com' || host.endsWith('.azion.com')) return seg.length >= 1; // R114 bare azion.com
  if (host === 'section.io' || host.endsWith('.section.io')) return seg.length >= 1; // R114 bare section.io
  if (host === 'quantil.com' || host.endsWith('.quantil.com')) return seg.length >= 1; // R114 bare quantil.com
  if (host === 'chinacache.com' || host.endsWith('.chinacache.com')) return seg.length >= 1; // R114 bare chinacache.com
  if (host === 'cdnetworks.com' || host.endsWith('.cdnetworks.com')) return seg.length >= 1; // R114 bare cdnetworks.com
  if (host === 'leaseweb.com' || host.endsWith('.leaseweb.com')) return seg.length >= 1; // R114 bare leaseweb.com
  if (host === 'gumlet.io' || host.endsWith('.gumlet.io')) return seg.length >= 1; // R113 bare gumlet.io
  if (host === 'afreeca.com' || host.endsWith('.afreeca.com')) return seg.length >= 1; // R113 bare afreeca.com
  if (host === 'peer5.com' || host.endsWith('.peer5.com')) return seg.length >= 1; // R113 bare peer5.com
  if (host === 'swarmify.com' || host.endsWith('.swarmify.com')) return seg.length >= 1; // R113 bare swarmify.com
  if (host === 'cloudimage.io' || host.endsWith('.cloudimage.io')) return seg.length >= 1; // R113 bare cloudimage.io
  if (host === 'sirv.com' || host.endsWith('.sirv.com')) return seg.length >= 1; // R113 bare sirv.com
  if (host === 'filestack.com' || host.endsWith('.filestack.com')) return seg.length >= 1; // R113 bare filestack.com
  if (host === 'uploadcare.com' || host.endsWith('.uploadcare.com')) return seg.length >= 1; // R113 bare uploadcare.com
  if (host === 'keycdn.com' || host.endsWith('.keycdn.com')) return seg.length >= 1; // R113 bare keycdn.com
  if (host === 'stackpath.com' || host.endsWith('.stackpath.com')) return seg.length >= 1; // R113 bare stackpath.com
  if (host === 'akamai.com' || host.endsWith('.akamai.com')) return seg.length >= 1; // R113 bare akamai.com
  if (host === 'fastly.com' || host.endsWith('.fastly.com')) return seg.length >= 1; // R113 bare fastly.com
  if (host === 'streamio.com' || host.endsWith('.streamio.com')) return seg.length >= 1; // R112 bare streamio.com
  if (host === 'videodelivery.net' || host.endsWith('.videodelivery.net')) return seg.length >= 1; // R112 bare videodelivery.net
  if (host === 'ecamm.com' || host.endsWith('.ecamm.com')) return seg.length >= 1; // R112 bare ecamm.com
  if (host === 'melonapp.com' || host.endsWith('.melonapp.com')) return seg.length >= 1; // R112 bare melonapp.com
  if (host === 'imagekit.io' || host.endsWith('.imagekit.io')) return seg.length >= 1; // R112 bare imagekit.io
  if (host === 'cloudinary.com' || host.endsWith('.cloudinary.com')) return seg.length >= 1; // R112 bare cloudinary.com
  if (host === 'hippo.video' || host.endsWith('.hippo.video')) return seg.length >= 1; // R112 bare hippo.video
  if (host === 'cincopa.com' || host.endsWith('.cincopa.com')) return seg.length >= 1; // R112 bare cincopa.com
  if (host === 'dubb.com' || host.endsWith('.dubb.com')) return seg.length >= 1; // R112 bare dubb.com
  if (host === 'wave.video' || host.endsWith('.wave.video')) return seg.length >= 1; // R112 bare wave.video
  if (host === 'xsplit.com' || host.endsWith('.xsplit.com')) return seg.length >= 1; // R112 bare xsplit.com
  if (host === '3q.video' || host.endsWith('.3q.video')) return seg.length >= 1; // R111 bare 3q.video
  if (host === 'vzaar.com' || host.endsWith('.vzaar.com')) return seg.length >= 1; // R111 bare vzaar.com
  if (host === 'wowza.com' || host.endsWith('.wowza.com')) return seg.length >= 1; // R111 bare wowza.com
  if (host === 'nanocosmos.de' || host.endsWith('.nanocosmos.de')) return seg.length >= 1; // R111 bare nanocosmos.de
  if (host === 'millicast.com' || host.endsWith('.millicast.com')) return seg.length >= 1; // R111 bare millicast.com
  if (host === 'justin.tv' || host.endsWith('.justin.tv')) return seg.length >= 1; // R111 bare justin.tv
  if (host === 'blip.tv' || host.endsWith('.blip.tv')) return seg.length >= 1; // R111 bare blip.tv
  if (host === 'stage6.com' || host.endsWith('.stage6.com')) return seg.length >= 1; // R111 bare stage6.com
  if (host === 'revver.com' || host.endsWith('.revver.com')) return seg.length >= 1; // R111 bare revver.com
  if (host === 'ooyala.com' || host.endsWith('.ooyala.com')) return seg.length >= 1; // R111 bare ooyala.com
  if (host === 'livepeer.org' || host.endsWith('.livepeer.org')) return seg.length >= 1; // R110 bare livepeer.org
  if (host === 'bunny.net' || host.endsWith('.bunny.net')) return seg.length >= 1; // R110 bare bunny.net
  if (host === 'echo360.com' || host.endsWith('.echo360.com')) return seg.length >= 1; // R110 bare echo360.com
  if (host === 'screencast.com' || host.endsWith('.screencast.com')) return seg.length >= 1; // R110 bare screencast.com
  if (host === 'clipchamp.com' || host.endsWith('.clipchamp.com')) return seg.length >= 1; // R110 bare clipchamp.com
  if (host === 'veed.io' || host.endsWith('.veed.io')) return seg.length >= 1; // R110 bare veed.io
  if (host === 'gfycat.com' || host.endsWith('.gfycat.com')) return seg.length >= 1; // R110 bare gfycat.com
  if (host === 'imgur.com' || host.endsWith('.imgur.com')) return seg.length >= 1; // R110 bare imgur.com
  if (host === 'clapper.app' || host.endsWith('.clapper.app')) return seg.length >= 1; // R110 bare clapper.app
  if (host === 'owncast.online' || host.endsWith('.owncast.online')) return seg.length >= 1; // R109 bare owncast.online
  if (host === 'streamlabs.com' || host.endsWith('.streamlabs.com')) return seg.length >= 1; // R109 bare streamlabs.com
  if (host === 'fastpix.io' || host.endsWith('.fastpix.io')) return seg.length >= 1; // R109 bare fastpix.io
  if (host === 'castr.com' || host.endsWith('.castr.com')) return seg.length >= 1; // R109 bare castr.com
  if (host === 'golightstream.com' || host.endsWith('.golightstream.com')) return seg.length >= 1; // R109 bare golightstream.com
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) return seg.length >= 1; // R109 bare vimeo.com
  if (host === 'joinpeertube.org' || host.endsWith('.joinpeertube.org')) return seg.length >= 1; // R109 bare joinpeertube.org
  if (host === 'sohu.com' || host.endsWith('.sohu.com')) return seg.length >= 1; // R109 bare sohu.com
  if (host === 'naver.com' || host.endsWith('.naver.com')) return seg.length >= 1; // R109 bare naver.com
  if (host === 'stream.me' || host.endsWith('.stream.me')) return seg.length >= 1; // R109 bare stream.me
  if (host === 'azubu.tv' || host.endsWith('.azubu.tv')) return seg.length >= 1; // R109 bare azubu.tv
  if (host === 'mlg.tv' || host.endsWith('.mlg.tv')) return seg.length >= 1; // R109 bare mlg.tv
  if (host === 'vid.me' || host.endsWith('.vid.me')) return seg.length >= 1; // R109 bare vid.me
  if (host === 'vine.co' || host.endsWith('.vine.co')) return seg.length >= 1; // R109 bare vine.co
  if (host === 'periscope.tv' || host.endsWith('.periscope.tv')) return seg.length >= 1; // R109 bare periscope.tv
  if (host === 'younow.com' || host.endsWith('.younow.com')) return seg.length >= 1; // R109 bare younow.com
  if (host === 'liveme.com' || host.endsWith('.liveme.com')) return seg.length >= 1; // R109 bare liveme.com
  if (host === 'bigo.tv' || host.endsWith('.bigo.tv')) return seg.length >= 1; // R109 bare bigo.tv
  if (host === 'tango.me' || host.endsWith('.tango.me')) return seg.length >= 1; // R109 bare tango.me
  if (host === 'imo.im' || host.endsWith('.imo.im')) return seg.length >= 1; // R109 bare imo.im
  if (host === 'diode.zone' || host.endsWith('.diode.zone')) return seg.length >= 1; // R109 bare diode.zone
  if (host === 'tilvids.com' || host.endsWith('.tilvids.com')) return seg.length >= 1; // R109 bare tilvids.com
  if (host === 'spectra.video' || host.endsWith('.spectra.video')) return seg.length >= 1; // R109 bare spectra.video
  if (host === 'ustream.tv' || host.endsWith('.ustream.tv')) return seg.length >= 1; // R108 bare ustream.tv
  if (host === 'livestream.com' || host.endsWith('.livestream.com')) return seg.length >= 1; // R108 bare livestream.com
  if (host === 'twitcasting.tv' || host.endsWith('.twitcasting.tv')) return seg.length >= 1; // R108 bare twitcasting.tv
  if (host === 'openrec.tv' || host.endsWith('.openrec.tv')) return seg.length >= 1; // R108 bare openrec.tv
  if (host === 'mildom.com' || host.endsWith('.mildom.com')) return seg.length >= 1; // R108 bare mildom.com
  if (host === 'huya.com' || host.endsWith('.huya.com')) return seg.length >= 1; // R108 bare huya.com
  if (host === 'douyu.com' || host.endsWith('.douyu.com')) return seg.length >= 1; // R108 bare douyu.com
  if (host === 'theta.tv' || host.endsWith('.theta.tv')) return seg.length >= 1; // R108 bare theta.tv
  if (host === 'vaughnlive.tv' || host.endsWith('.vaughnlive.tv')) return seg.length >= 1; // R108 bare vaughnlive.tv
  if (host === 'picarto.tv' || host.endsWith('.picarto.tv')) return seg.length >= 1; // R108 bare picarto.tv
  if (host === 'vimm.tv' || host.endsWith('.vimm.tv')) return seg.length >= 1; // R108 bare vimm.tv
  if (host === 'glimesh.tv' || host.endsWith('.glimesh.tv')) return seg.length >= 1; // R108 bare glimesh.tv
  if (host === 'caffeine.tv' || host.endsWith('.caffeine.tv')) return seg.length >= 1; // R108 bare caffeine.tv
  if (host === 'rooter.gg' || host.endsWith('.rooter.gg')) return seg.length >= 1; // R108 bare rooter.gg
  if (host === 'loco.gg' || host.endsWith('.loco.gg')) return seg.length >= 1; // R108 bare loco.gg
  if (host === 'mxplayer.in' || host.endsWith('.mxplayer.in')) return seg.length >= 1; // R108 bare mxplayer.in
  if (host === 'zee5.com' || host.endsWith('.zee5.com')) return seg.length >= 1; // R108 bare zee5.com
  if (host === 'sonyliv.com' || host.endsWith('.sonyliv.com')) return seg.length >= 1; // R108 bare sonyliv.com
  if (host === 'hotstar.com' || host.endsWith('.hotstar.com')) return seg.length >= 1; // R108 bare hotstar.com
  if (host === 'jiocinema.com' || host.endsWith('.jiocinema.com')) return seg.length >= 1; // R108 bare jiocinema.com
  if (host === 'erosnow.com' || host.endsWith('.erosnow.com')) return seg.length >= 1; // R108 bare erosnow.com
  if (host === 'hungama.com' || host.endsWith('.hungama.com')) return seg.length >= 1; // R108 bare hungama.com
  if (host === 'aha.video' || host.endsWith('.aha.video')) return seg.length >= 1; // R108 bare aha.video
  if (host === 'sunnxt.com' || host.endsWith('.sunnxt.com')) return seg.length >= 1; // R108 bare sunnxt.com
  if (host === 'hoichoi.tv' || host.endsWith('.hoichoi.tv')) return seg.length >= 1; // R108 bare hoichoi.tv
  if (host === 'd.tube' || host.endsWith('.d.tube')) return seg.length >= 1; // R107 bare d.tube
  if (host === 'lbry.tv' || host.endsWith('.lbry.tv')) return seg.length >= 1; // R107 bare lbry.tv
  if (host === 'player.vimeo.com' || host.endsWith('.player.vimeo.com')) return seg.length >= 1; // R107 bare player.vimeo.com
  if (host === 'mixer.com' || host.endsWith('.mixer.com')) return seg.length >= 1; // R107 bare mixer.com
  if (host === 'beam.pro' || host.endsWith('.beam.pro')) return seg.length >= 1; // R107 bare beam.pro
  if (host === 'smashcast.tv' || host.endsWith('.smashcast.tv')) return seg.length >= 1; // R107 bare smashcast.tv
  if (host === 'hitbox.tv' || host.endsWith('.hitbox.tv')) return seg.length >= 1; // R107 bare hitbox.tv
  if (host === 'mgtv.com' || host.endsWith('.mgtv.com')) return seg.length >= 1; // R107 bare mgtv.com
  if (host === 'ixigua.com' || host.endsWith('.ixigua.com')) return seg.length >= 1; // R107 bare ixigua.com
  if (host === 'nimo.tv' || host.endsWith('.nimo.tv')) return seg.length >= 1; // R107 bare nimo.tv
  if (host === 'booyah.live' || host.endsWith('.booyah.live')) return seg.length >= 1; // R107 bare booyah.live
  if (host === 'snackvideo.com' || host.endsWith('.snackvideo.com')) return seg.length >= 1; // R107 bare snackvideo.com
  if (host === 'mojapp.in' || host.endsWith('.mojapp.in')) return seg.length >= 1; // R107 bare mojapp.in
  if (host === 'sharechat.com' || host.endsWith('.sharechat.com')) return seg.length >= 1; // R107 bare sharechat.com
  if (host === 'chingari.io' || host.endsWith('.chingari.io')) return seg.length >= 1; // R107 bare chingari.io
  if (host === 'roposo.com' || host.endsWith('.roposo.com')) return seg.length >= 1; // R107 bare roposo.com
  if (host === 'vidio.com' || host.endsWith('.vidio.com')) return seg.length >= 1; // R107 bare vidio.com
  if (host === 'viu.com' || host.endsWith('.viu.com')) return seg.length >= 1; // R107 bare viu.com
  if (host === 'iflix.com' || host.endsWith('.iflix.com')) return seg.length >= 1; // R107 bare iflix.com
  if (host === 'catchplay.com' || host.endsWith('.catchplay.com')) return seg.length >= 1; // R107 bare catchplay.com
  if (host === 'mewatch.sg' || host.endsWith('.mewatch.sg')) return seg.length >= 1; // R107 bare mewatch.sg
  if (host === 'smotrim.ru' || host.endsWith('.smotrim.ru')) return seg.length >= 1; // R105 bare smotrim.ru
  if (host === 'ivi.ru' || host.endsWith('.ivi.ru')) return seg.length >= 1; // R105 bare ivi.ru
  if (host === 'kinopoisk.ru' || host.endsWith('.kinopoisk.ru')) return seg.length >= 1; // R105 bare kinopoisk.ru
  if (host === 'megogo.net' || host.endsWith('.megogo.net')) return seg.length >= 1; // R105 bare megogo.net
  if (host === 'pluto.tv' || host.endsWith('.pluto.tv')) return seg.length >= 1; // R105 bare pluto.tv
  if (host === 'tubi.tv' || host.endsWith('.tubi.tv')) return seg.length >= 1; // R105 bare tubi.tv
  if (host === 'freevee.com' || host.endsWith('.freevee.com')) return seg.length >= 1; // R105 bare freevee.com
  if (host === 'crackle.com' || host.endsWith('.crackle.com')) return seg.length >= 1; // R105 bare crackle.com
  if (host === 'plex.tv' || host.endsWith('.plex.tv')) return seg.length >= 1; // R105 bare plex.tv
  if (host === 'roku.com' || host.endsWith('.roku.com')) return seg.length >= 1; // R105 bare roku.com
  if (host === 'fubo.tv' || host.endsWith('.fubo.tv')) return seg.length >= 1; // R105 bare fubo.tv
  if (host === 'sling.com' || host.endsWith('.sling.com')) return seg.length >= 1; // R105 bare sling.com
  if (host === 'philo.com' || host.endsWith('.philo.com')) return seg.length >= 1; // R105 bare philo.com
  if (host === 'hayu.com' || host.endsWith('.hayu.com')) return seg.length >= 1; // R105 bare hayu.com
  if (host === 'britbox.com' || host.endsWith('.britbox.com')) return seg.length >= 1; // R105 bare britbox.com
  if (host === 'acorn.tv' || host.endsWith('.acorn.tv')) return seg.length >= 1; // R105 bare acorn.tv
  if (host === 'peertube.tv' || host.endsWith('.peertube.tv')) return seg.length >= 1; // R105 bare peertube.tv
  if (host === 'veoh.com' || host.endsWith('.veoh.com')) return seg.length >= 1; // R104 bare veoh.com
  if (host === 'metacafe.com' || host.endsWith('.metacafe.com')) return seg.length >= 1; // R104 bare metacafe.com
  if (host === 'vbox7.com' || host.endsWith('.vbox7.com')) return seg.length >= 1; // R104 bare vbox7.com
  if (host === 'dzen.ru' || host.endsWith('.dzen.ru')) return seg.length >= 1; // R104 bare dzen.ru
  if (host === 'youku.com' || host.endsWith('.youku.com')) return seg.length >= 1; // R104 bare youku.com
  if (host === 'iqiyi.com' || host.endsWith('.iqiyi.com')) return seg.length >= 1; // R104 bare iqiyi.com
  if (host === 'v.qq.com' || host.endsWith('.v.qq.com')) return seg.length >= 1; // R104 bare v.qq.com
  if (host === 'acfun.cn' || host.endsWith('.acfun.cn')) return seg.length >= 1; // R104 bare acfun.cn
  if (host === '56.com' || host.endsWith('.56.com')) return seg.length >= 1; // R104 bare 56.com
  if (host === 'myvideo.de' || host.endsWith('.myvideo.de')) return seg.length >= 1; // R104 bare myvideo.de
  if (host === 'clipfish.de' || host.endsWith('.clipfish.de')) return seg.length >= 1; // R104 bare clipfish.de
  if (host === 'sevenload.com' || host.endsWith('.sevenload.com')) return seg.length >= 1; // R104 bare sevenload.com
  if (host === 'maxdome.de' || host.endsWith('.maxdome.de')) return seg.length >= 1; // R104 bare maxdome.de
  if (host === 'joyn.de' || host.endsWith('.joyn.de')) return seg.length >= 1; // R104 bare joyn.de
  if (host === 'player.fm' || host.endsWith('.player.fm')) return seg.length >= 1; // R103 bare player.fm
  if (host === 'rss.com' || host.endsWith('.rss.com')) return seg[0] === 'podcasts' && seg.length >= 2; // R98 show
  if (host === 'captivate.fm' || host.endsWith('.captivate.fm')) return seg.length >= 1; // R98 bare show
  if (host === 'simplecast.com' || host.endsWith('.simplecast.com')) return seg.length >= 1; // R98 bare show
  if (host === 'acast.com' || host.endsWith('.acast.com')) return seg.length >= 1; // R99 bare acast show
  if (host === 'iheart.com' || host.endsWith('.iheart.com')) return seg.length >= 1; // R103 bare iheart.com
  if (host === 'overcast.fm' || host.endsWith('.overcast.fm')) return seg.length >= 1 && (seg[0].startsWith('+') || seg[0].startsWith('itunes')); // R97 itunes
  if (host === 'pca.st') return seg.length >= 1;
  if (host === 'tunein.com' || host.endsWith('.tunein.com')) return seg.length >= 1; // R103 bare tunein.com
  // R62: podcast/record hosts — only episode-shaped paths qualify.
  if (host === 'spreaker.com' || host.endsWith('.spreaker.com')) return seg.length >= 1; // R102 bare spreaker.com
  if (host === 'sproutvideo.com' || host.endsWith('.sproutvideo.com')) return seg.length >= 1; // R101 bare sproutvideo.com
  if (host === 'dacast.com' || host.endsWith('.dacast.com')) return seg.length >= 1; // R101 bare dacast.com
  if (host === 'gumlet.com' || host.endsWith('.gumlet.com')) return seg.length >= 1; // R101 bare gumlet.com
  if (host === 'vdocipher.com' || host.endsWith('.vdocipher.com')) return seg.length >= 1; // R101 bare vdocipher.com
  if (host === 'bunnycdn.com' || host.endsWith('.bunnycdn.com')) return seg.length >= 1; // R101 bare bunnycdn.com
  if (host === 'api.video' || host.endsWith('.api.video')) return seg.length >= 1; // R101 bare api.video
  if (host === 'jwplatform.com' || host.endsWith('.jwplatform.com')) return seg.length >= 1; // R101 bare jwplatform.com
  if (host === 'hearthis.at' || host.endsWith('.hearthis.at')) return seg.length >= 1; // R101 bare hearthis.at
  if (host === 'wistia.com' || host.endsWith('.wistia.com')) return seg.length >= 1; // R100 bare wistia.com
  if (host === 'dlive.tv' || host.endsWith('.dlive.tv')) return seg.length >= 1; // R100 bare dlive.tv
  if (host === 'nebula.tv' || host.endsWith('.nebula.tv')) return seg.length >= 1; // R100 bare nebula.tv
  if (host === 'floatplane.com' || host.endsWith('.floatplane.com')) return seg.length >= 1; // R100 bare floatplane.com
  if (host === 'panopto.com' || host.endsWith('.panopto.com')) return seg.length >= 1; // R100 bare panopto.com
  if (host === 'kaltura.com' || host.endsWith('.kaltura.com')) return seg.length >= 1; // R100 bare kaltura.com
  if (host === 'brightcove.com' || host.endsWith('.brightcove.com')) return seg.length >= 1; // R100 bare brightcove.com
  if (host === 'jwplayer.com' || host.endsWith('.jwplayer.com')) return seg.length >= 1; // R100 bare jwplayer.com
  if (host === 'echo360.org' || host.endsWith('.echo360.org')) return seg.length >= 1; // R100 bare echo360.org
  if (host === 'yuja.com' || host.endsWith('.yuja.com')) return seg.length >= 1; // R100 bare yuja.com
  if (host === 'mediasite.com' || host.endsWith('.mediasite.com')) return seg.length >= 1; // R100 bare mediasite.com
  if (host === 'curiositystream.com' || host.endsWith('.curiositystream.com')) return seg.length >= 1; // R100 bare curiositystream.com
  if (host === 'magellantv.com' || host.endsWith('.magellantv.com')) return seg.length >= 1; // R100 bare magellantv.com
  if (host === 'watchnebula.com' || host.endsWith('.watchnebula.com')) return seg.length >= 1; // R100 bare watchnebula.com
  if (host === 'wistia.net' || host.endsWith('.wistia.net')) return seg.length >= 1; // R100 bare wistia.net
  if (host === 'kick.com' || host.endsWith('.kick.com')) return seg.length >= 1; // R100 bare kick.com
  if (host === 'trovo.live' || host.endsWith('.trovo.live')) return seg.length >= 1; // R100 bare trovo.live
  if (host === 'kapwing.com' || host.endsWith('.kapwing.com')) return seg.length >= 1; // R100 bare kapwing.com
  if (host === 'podigee.io' || host.endsWith('.podigee.io')) return seg.length >= 1; // R99 bare podigee
  if (host === 'restream.io' || host.endsWith('.restream.io')) return seg.length >= 1; // R99 bare restream
  if (host === 'anchor.fm' || host.endsWith('.anchor.fm')) return seg.length >= 1; // R98 bare show
  if (host === 'podcasters.spotify.com' || host === 'creators.spotify.com') return (seg[0] === 'pod' && seg[1] === 'show' && seg.length >= 3) || seg.some((x, i) => x === 'episodes' && Boolean(seg[i + 1])); // R98 pod/show
  if (host === 'podomatic.com' || host.endsWith('.podomatic.com')) return seg.length >= 1; // R102 bare podomatic.com
  if (host === 'megaphone.fm' || host.endsWith('.megaphone.fm')) return seg.length >= 1; // R98
  if (host === 'art19.com' || host.endsWith('.art19.com')) return seg.length >= 1; // R102 bare art19.com
  if (host === 'omny.fm' || host.endsWith('.omny.fm')) return seg.length >= 1; // R101 bare omny.fm
  if (host === 'audioboom.com' || host.endsWith('.audioboom.com')) return seg.length >= 1; // R102 bare audioboom.com
  if (host === 'blogtalkradio.com' || host.endsWith('.blogtalkradio.com')) return seg.length >= 1; // R102 bare blogtalkradio.com
  if (host === 'redcircle.com' || host.endsWith('.redcircle.com')) return seg.length >= 1; // R102 bare redcircle.com
  if (host === 'riverside.fm' || host.endsWith('.riverside.fm')) return seg.length >= 1; // R99 bare riverside
  if (host === 'descript.com' || host.endsWith('.descript.com')) return seg.length >= 1; // R99 bare descript
  if (host === 'tella.tv' || host.endsWith('.tella.tv')) return seg[0] === 'video' && seg.length >= 2;
  if (host === 'screenpal.com' || host.endsWith('.screenpal.com')) return seg[0] === 'watch' && seg.length >= 2;
  if (host === 'screencast.com' || host.endsWith('.screencast.com')) return seg[0] === 't' && seg.length >= 2;
  if (host === 'komododecks.com' || host.endsWith('.komododecks.com')) return seg[0] === 'recordings' && seg.length >= 2;
  // R63: record/transcript hosts — only shaped paths qualify.
  if (host === 'libsyn.com' || host.endsWith('.libsyn.com')) return seg.length >= 1; // R101 bare libsyn.com
  if (host === 'zencastr.com' || host.endsWith('.zencastr.com')) return seg.length >= 1; // R99 bare zencastr
  if (host === 'veed.io' || host.endsWith('.veed.io')) return seg[0] === 'view' && seg.length >= 2;
  if (host === 'otter.ai' || host.endsWith('.otter.ai')) return seg[0] === 'u' && seg.length >= 2;
  if (host === 'fireflies.ai' || host.endsWith('.fireflies.ai')) return seg[0] === 'view' && seg.length >= 2;
  if (host === 'tldv.io' || host.endsWith('.tldv.io')) return seg[0] === 'app' && seg[1] === 'meetings' && seg.length >= 3;
  // R64: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'read.ai' || host.endsWith('.read.ai')) return seg.some((x, i) => (x === 'meetings' || x === 'meeting') && Boolean(seg[i + 1])); // R66 singular
  if (host === 'meetgeek.ai' || host.endsWith('.meetgeek.ai')) return (seg[0] === 'share' || seg[0] === 'meeting') && seg.length >= 2; // R65 bare-domain meeting path
  if (host === 'sembly.ai' || host.endsWith('.sembly.ai')) return seg[0] === 'meeting' && seg.length >= 2;
  if (host === 'notta.ai' || host.endsWith('.notta.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'sonix.ai' || host.endsWith('.sonix.ai')) return seg[0] === 'r' && seg.length >= 2;
  if (host === 'trint.com' || host.endsWith('.trint.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'happyscribe.com' || host.endsWith('.happyscribe.com')) return seg[0] === 'transcriptions' && seg.length >= 2;
  // R65: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'avoma.com' || host.endsWith('.avoma.com')) return (seg[0] === 'meetings' || seg[0] === 'meeting') && seg.length >= 2;
  if (host === 'chorus.ai' || host.endsWith('.chorus.ai')) return (seg[0] === 'meetings' || seg[0] === 'meeting') && seg.length >= 2;
  if (host === 'gong.io' || host.endsWith('.gong.io')) return (seg[0] === 'call' || seg[0] === 'calls') && seg.length >= 2;
  if (host === 'airgram.io' || host.endsWith('.airgram.io')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'supernormal.com' || host.endsWith('.supernormal.com')) return (seg[0] === 'meeting' || seg[0] === 'meetings') && seg.length >= 2;
  if (host === 'meetjamie.ai' || host.endsWith('.meetjamie.ai')) return (seg[0] === 'share' || seg[0] === 'meeting') && seg.length >= 2;
  if (host === 'bluedothq.com' || host.endsWith('.bluedothq.com') || host === 'bluedot.so' || host.endsWith('.bluedot.so')) return seg[0] === 'share' && seg.length >= 2;
  // R66: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'granola.ai' || host.endsWith('.granola.ai')) return (seg[0] === 'd' || seg[0] === 'note' || seg[0] === 'notes') && seg.length >= 2;
  if (host === 'krisp.ai' || host.endsWith('.krisp.ai')) return (seg[0] === 'meeting' || seg[0] === 'meetings') && seg.length >= 2;
  if (host === 'circleback.ai' || host.endsWith('.circleback.ai')) return (seg[0] === 'meeting' || seg[0] === 'share') && seg.length >= 2;
  if (host === 'meetrecord.com' || host.endsWith('.meetrecord.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'fellow.app' || host.endsWith('.fellow.app')) return (seg[0] === 'meeting' || seg[0] === 'meetings') && seg.length >= 2;
  if (host === 'scribbl.co' || host.endsWith('.scribbl.co')) return seg[0] === 'share' && seg.length >= 2;
  // R67: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'tactiq.io' || host.endsWith('.tactiq.io')) return (seg[0] === 'meeting' || seg[0] === 'meetings') && seg.length >= 2;
  if (host === 'voicenotes.com' || host.endsWith('.voicenotes.com')) return (seg[0] === 'note' || seg[0] === 'notes') && seg.length >= 2;
  if (host === 'plaud.ai' || host.endsWith('.plaud.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'limitless.ai' || host.endsWith('.limitless.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'clari.com' || host.endsWith('.clari.com')) return (seg[0] === 'call' || seg[0] === 'calls') && seg.length >= 2;
  if (host === 'dovetail.com' || host.endsWith('.dovetail.com')) return seg[0] === 'share' && seg.length >= 2;
  // R68: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'wudpecker.io' || host.endsWith('.wudpecker.io')) return (seg[0] === 'meeting' || seg[0] === 'meetings') && seg.length >= 2;
  if (host === 'nyota.ai' || host.endsWith('.nyota.ai')) return (seg[0] === 'meeting' || seg[0] === 'meetings') && seg.length >= 2;
  if (host === 'hyprnote.com' || host.endsWith('.hyprnote.com')) return (seg[0] === 'note' || seg[0] === 'notes') && seg.length >= 2;
  if (host === 'spellar.ai' || host.endsWith('.spellar.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'meetily.ai' || host.endsWith('.meetily.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'assemblyai.com' || host.endsWith('.assemblyai.com')) return seg[0] === 'share' && seg.length >= 2;
  // R69: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'sybill.ai' || host.endsWith('.sybill.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'deepgram.com' || host.endsWith('.deepgram.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'rev.com' || host.endsWith('.rev.com')) return (seg[0] === 'transcript' || seg[0] === 'share') && seg.length >= 2;
  if (host === 'squadcast.fm' || host.endsWith('.squadcast.fm')) return seg.length >= 1; // R99 bare squadcast
  if (host === 'podcastle.ai' || host.endsWith('.podcastle.ai')) return seg.length >= 1; // R99 bare podcastle
  if (host === 'cleanvoice.ai' || host.endsWith('.cleanvoice.ai')) return seg[0] === 'share' && seg.length >= 2;
  // R70: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'speechmatics.com' || host.endsWith('.speechmatics.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'gladia.io' || host.endsWith('.gladia.io')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'rev.ai' || host.endsWith('.rev.ai')) return (seg[0] === 'transcript' || seg[0] === 'share') && seg.length >= 2;
  if (host === 'balto.ai' || host.endsWith('.balto.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'observe.ai' || host.endsWith('.observe.ai')) return (seg[0] === 'call' || seg[0] === 'calls') && seg.length >= 2;
  if (host === 'cresta.com' || host.endsWith('.cresta.com')) return seg[0] === 'share' && seg.length >= 2;
  // R71: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'castmagic.io' || host.endsWith('.castmagic.io')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'podsqueeze.com' || host.endsWith('.podsqueeze.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'auphonic.com' || host.endsWith('.auphonic.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'elevenlabs.io' || host.endsWith('.elevenlabs.io')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'murf.ai' || host.endsWith('.murf.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'lovo.ai' || host.endsWith('.lovo.ai')) return seg[0] === 'share' && seg.length >= 2;
  // R72: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'speechify.com' || host.endsWith('.speechify.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'play.ht' || host.endsWith('.play.ht')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'wellsaidlabs.com' || host.endsWith('.wellsaidlabs.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'resemble.ai' || host.endsWith('.resemble.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'typecast.ai' || host.endsWith('.typecast.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'voicemaker.in' || host.endsWith('.voicemaker.in')) return seg[0] === 'share' && seg.length >= 2;
  // R74: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'pictory.ai' || host.endsWith('.pictory.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'invideo.io' || host.endsWith('.invideo.io')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'runwayml.com' || host.endsWith('.runwayml.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'pika.art' || host.endsWith('.pika.art')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'lumalabs.ai' || host.endsWith('.lumalabs.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'kapwing.com' || host.endsWith('.kapwing.com')) return seg[0] === 'share' && seg.length >= 2;
  // R75: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'klingai.com' || host.endsWith('.klingai.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'hailuoai.video' || host.endsWith('.hailuoai.video')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'vidu.com' || host.endsWith('.vidu.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'haiper.ai' || host.endsWith('.haiper.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'leonardo.ai' || host.endsWith('.leonardo.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'ideogram.ai' || host.endsWith('.ideogram.ai')) return seg[0] === 'share' && seg.length >= 2;
  // R76: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'freepik.com' || host.endsWith('.freepik.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'krea.ai' || host.endsWith('.krea.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'recraft.ai' || host.endsWith('.recraft.ai')) return seg[0] === 'share' && seg.length >= 2;
  // R77: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'midjourney.com' || host.endsWith('.midjourney.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'stability.ai' || host.endsWith('.stability.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'playgroundai.com' || host.endsWith('.playgroundai.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'lexica.art' || host.endsWith('.lexica.art')) return seg[0] === 'share' && seg.length >= 2;
  // R78: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'viggle.ai' || host.endsWith('.viggle.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'hedra.com' || host.endsWith('.hedra.com')) return seg[0] === 'share' && seg.length >= 2;
  // R79: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'opusclip.com' || host.endsWith('.opusclip.com')) return seg[0] === 'share' && seg.length >= 2;
  // R80: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'elai.io' || host.endsWith('.elai.io')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'hourone.ai' || host.endsWith('.hourone.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'deepbrain.io' || host.endsWith('.deepbrain.io')) return seg[0] === 'share' && seg.length >= 2;
  // R81: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'tavus.io' || host.endsWith('.tavus.io')) return seg[0] === 'share' && seg.length >= 2;
  // R82: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'aiva.ai' || host.endsWith('.aiva.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'soundraw.io' || host.endsWith('.soundraw.io')) return seg[0] === 'share' && seg.length >= 2;
  // R83: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'boomy.com' || host.endsWith('.boomy.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'ampermusic.com' || host.endsWith('.ampermusic.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'amper.ai' || host.endsWith('.amper.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'jukedeck.com' || host.endsWith('.jukedeck.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'ecrettmusic.com' || host.endsWith('.ecrettmusic.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'ecrett.com' || host.endsWith('.ecrett.com')) return seg[0] === 'share' && seg.length >= 2;
  // R84: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'bandlab.com' || host.endsWith('.bandlab.com')) return seg.length >= 1; // R102 bare bandlab.com
  if (host === 'splice.com' || host.endsWith('.splice.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'landr.com' || host.endsWith('.landr.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'hooktheory.com' || host.endsWith('.hooktheory.com')) return seg[0] === 'share' && seg.length >= 2;
  // R85: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'audius.co' || host.endsWith('.audius.co')) return seg.length >= 1; // R102 bare audius.co
  if (host === 'beatstars.com' || host.endsWith('.beatstars.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'airbit.com' || host.endsWith('.airbit.com')) return seg[0] === 'share' && seg.length >= 2;
  // R91: qobuz song/track/album kin; R86 share.
  if (host === 'qobuz.com' || host.endsWith('.qobuz.com')) return seg.length >= 1; // R103 bare qobuz.com
  // R87: napster/anghami — only shaped paths qualify.
  if (host === 'napster.com' || host.endsWith('.napster.com')) return seg.length >= 1; // R103 bare napster.com
  if (host === 'anghami.com' || host.endsWith('.anghami.com')) return seg.length >= 1; // R103 bare anghami.com
  // R88: boomplay/jiosaavn — only shaped paths qualify.
  if (host === 'boomplay.com' || host.endsWith('.boomplay.com')) return (seg[0] === 'share' && seg.length >= 2) || seg.some((x, i) => (x === 'song' || x === 'track') && Boolean(seg[i + 1]));
  if (host === 'jiosaavn.com' || host.endsWith('.jiosaavn.com')) return (seg[0] === 'share' && seg.length >= 2) || seg.some((x, i) => (x === 'song' || x === 'track') && Boolean(seg[i + 1]));
  // R89: wynk/gaana — only shaped paths qualify.
  if (host === 'wynk.in' || host.endsWith('.wynk.in')) return (seg[0] === 'share' && seg.length >= 2) || seg.some((x, i) => (x === 'song' || x === 'track') && Boolean(seg[i + 1]));
  if (host === 'gaana.com' || host.endsWith('.gaana.com')) return (seg[0] === 'share' && seg.length >= 2) || seg.some((x, i) => (x === 'song' || x === 'track') && Boolean(seg[i + 1]));
  // R90: hungama/saavn — only shaped paths qualify.
  if (host === 'hungama.com' || host.endsWith('.hungama.com')) return (seg[0] === 'share' && seg.length >= 2) || seg.some((x, i) => (x === 'song' || x === 'track') && Boolean(seg[i + 1]));
  if (host === 'saavn.com' || host.endsWith('.saavn.com')) return (seg[0] === 'share' && seg.length >= 2) || seg.some((x, i) => (x === 'song' || x === 'track') && Boolean(seg[i + 1]));
  // R73: meeting/transcript hosts — only shaped paths qualify.
  if (host === 'narakeet.com' || host.endsWith('.narakeet.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'fliki.ai' || host.endsWith('.fliki.ai')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'synthesia.io' || host.endsWith('.synthesia.io')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'heygen.com' || host.endsWith('.heygen.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'd-id.com' || host.endsWith('.d-id.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'colossyan.com' || host.endsWith('.colossyan.com')) return seg[0] === 'share' && seg.length >= 2;
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
    return /^\d+$/.test(seg[0] || '') || (seg[0] === 'video' && /^\d+$/.test(seg[1] || ''));
  }
  if (host === 'fireside.fm' || host.endsWith('.fireside.fm')) return seg.length >= 1; // R102 bare fireside.fm
  if (host === 'reverbnation.com' || host.endsWith('.reverbnation.com')) return seg.length >= 1; // R102 bare reverbnation.com
  if (host === 'clyp.it' || host.endsWith('.clyp.it')) return seg.length >= 1; // R102 bare clyp.it
  if (host === 'vocaroo.com' || host.endsWith('.vocaroo.com')) return seg.length >= 1; // R102 bare vocaroo.com
  if (host === 'speakpipe.com' || host.endsWith('.speakpipe.com')) return seg.length >= 1; // R102 bare speakpipe.com
  if (host === 'chirbit.com' || host.endsWith('.chirbit.com')) return seg.length >= 1; // R102 bare chirbit.com
  if (host === 'podurama.com' || host.endsWith('.podurama.com')) return seg.length >= 1; // R102 bare podurama.com
  return false;
}

/**
 * Review 12 #15/#21: a Zoom JOIN link (zoom.us/j/…, /s/…, /w/…, /my/…)
 * sits on a recording host but is a live-meeting door, never a
 * recording — only zoom.us/rec/… is a recording. Harvesting/publishing
 * a join link as "the recording" sends parents into the meeting room.
 */
export function isZoomJoinLinkUrl(url: string): boolean {
  const u = parseHttpUrl(url);
  if (!u) return false;
  const host = hostOf(u);
  if (host !== 'zoom.us' && !host.endsWith('.zoom.us')
    && host !== 'zoom.com' && !host.endsWith('.zoom.com')
    && host !== 'zoomgov.com' && !host.endsWith('.zoomgov.com')) return false; // R50
  return !u.pathname.toLowerCase().startsWith('/rec/');
}

/**
 * Review 12 #15: a YouTube playlist link (…/playlist?list=… or any
 * watch URL carrying list=) names a collection — e.g. the channel
 * playlist printed in a report footer — not this lesson's recording.
 */
export function isPlaylistLinkUrl(url: string): boolean {
  const u = parseHttpUrl(url);
  if (!u) return false;
  const host = hostOf(u);
  if (host !== 'youtube.com' && !host.endsWith('.youtube.com') && host !== 'youtu.be'
    && host !== 'youtube-nocookie.com' && !host.endsWith('.youtube-nocookie.com')) return false; // R51 nocookie playlist
  return u.pathname.toLowerCase().startsWith('/playlist') || u.searchParams.has('list');
}

/**
 * First recording-host URL found in free text (e.g. the edited parent
 * report message), or undefined when the text holds no recording link.
 * Material links (LearningApps, Drive, Docs, WhatsApp, anything else)
 * are never returned — there is no catch-all fallback.
 *
 * Review 12 #15: Zoom join links and playlist links are skipped, as is
 * any URL in `excludeUrls` (the caller passes the part-2 link, so the
 * part-2 URL printed first in the message is never harvested into the
 * part-1 slot).
 */
export function pickRecordingLinkFromMessageText(
  text: string | undefined | null,
  excludeUrls: Array<string | undefined | null> = []
): string | undefined {
  if (!text || typeof text !== 'string') return undefined;
  // Round16: Arabic punctuation and angle/markdown brackets stuck to the
  // harvested URL; an excluded part-2 link differing only by a trailing
  // slash/punctuation was harvested into the part-1 slot.
  const stripTail = (u: string) => u.replace(/[).,;:!?\u060C\u061B\u061F>\]}]+$/, '');
  const normalizeForExclude = (u: string) => stripTail(u.trim()).replace(/\/+$/, '');
  const excluded = new Set(
    (Array.isArray(excludeUrls) ? excludeUrls : [])
      .map((u) => normalizeForExclude(String(u || '')))
      .filter(Boolean)
  );
  const urls: string[] = (text.match(/https?:\/\/[^\s\n\r"'<>]+/g) || []).map(stripTail);
  return urls.find(
    (u) =>
      isRecordingLinkUrl(u) &&
      isRecordingShapedUrl(u) &&
      !isZoomJoinLinkUrl(u) &&
      !isPlaylistLinkUrl(u) &&
      !excluded.has(normalizeForExclude(u))
  );
}
