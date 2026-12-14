"""Read just one public document chosen by the author; never send credentials or follow links."""
import http.client
import ipaddress
import re
import socket
import ssl
import os
import urllib.parse
import urllib.request
import urllib.error
from html.parser import HTMLParser

LIMIT = 1_500_000


class Document(HTMLParser):
    omit = {'script', 'style', 'template', 'noscript', 'svg', 'iframe', 'head'}
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = []
        self.blocks = []

    def handle_starttag(self, tag, attrs):
        if tag in self.omit:
            self.hidden.append(tag)
        if tag in {'p','br','div','li','h1','h2','h3','section','td','tr','article'}:
            self.blocks.append(' ')

    def handle_endtag(self, tag):
        if self.hidden and tag == self.hidden[-1]:
            self.hidden.pop()
        if tag in {'p','li','div','td'}:
            self.blocks.append(' ')

    def handle_data(self, text):
        if not self.hidden:
            self.blocks.append(text)


def split_target(url):
    if not isinstance(url, str) or len(url)>1000 or re.search(r'[\\\x00-\x20\x7f]',url):
        raise ValueError('공개 HTTPS 원문 주소를 입력하세요.')
    u = urllib.parse.urlsplit(url)
    host = (u.hostname or '').encode('idna').decode('ascii').lower().rstrip('.')
    blocked = ('chatgpt.com','chat.openai.com','claude.ai','gemini.google.com','localhost','local','internal')
    if (u.scheme != 'https' or u.username is not None or u.password is not None or u.port not in (443,None)
        or '.' not in host or not re.fullmatch(r'[a-z0-9.-]+',host)
        or any(host==s or host.endswith('.'+s) for s in blocked)):
        raise ValueError('공개 HTTPS 원문만 조회할 수 있습니다. 대화·로그인 주소는 제외됩니다.')
    target = (u.path or '/') + ('?'+u.query if u.query else '')
    return host,urllib.parse.quote(target, safe="/:!$&'()*+,;=@%?-._~")


def public_target(url):
    host,path=split_target(url)
    # A single resolution, then a pinned public IPv4 socket with normal certificate and SNI checks.
    results = socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)
    ips = [ipaddress.ip_address(x[4][0]) for x in results]
    if any(not a.is_global or a.is_multicast or a.is_reserved or a.is_loopback or a.is_link_local or
           a.is_unspecified or (a.version==6 and (a.ipv4_mapped or a.sixtofour or a.teredo)) for a in ips):
        raise ValueError('공개 원문 주소를 확인하세요.')
    ip = next((a for a in ips if a.version==4),None)
    if not ip:
        raise ValueError('이 사이트에서는 자동 대조를 지원하지 않습니다. 직접 확인하세요.')
    return host,str(ip),path


def read_body(r):
    if r.status!=200:
        raise ValueError('원문이 열리지 않습니다. 리디렉션과 인증은 지원하지 않으므로 링크를 직접 확인하세요.')
    mime=r.headers.get_content_type()
    if mime not in ('text/html','text/plain','application/xhtml+xml') or r.headers.get('Content-Encoding','identity')!='identity':
        raise ValueError('공개 HTML·텍스트만 자동 대조할 수 있습니다. 원문을 직접 열어 확인하세요.')
    data=r.read(LIMIT+1)
    if len(data)>LIMIT:
        raise ValueError('1.5 MB를 넘는 원문은 직접 열어 확인하세요.')
    return mime,data.decode(r.headers.get_content_charset() or 'utf-8',errors='replace')


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        raise ValueError('주소가 변경된 원문은 링크를 직접 확인하세요.')


def fetch(url):
    host,path=split_target(url)
    headers={"User-Agent":"NameTagStudio/1.0 (user-initiated quote check)",
             "Accept":"text/html, text/plain", "Accept-Encoding":"identity"}
    # Optional managed network: only exact domains explicitly trusted by the machine operator.
    allowed={v.strip().lower() for v in os.environ.get('NAMETAG_PROXY_HOSTS','').split(',') if v.strip()}
    if host in allowed and not host.replace('.','').isnumeric():
        proxy=urllib.request.getproxies().get('https')
        if not proxy or urllib.request.proxy_bypass(host):
            raise ValueError('승인한 HTTPS 프록시 설정을 확인하세요.')
        client=urllib.request.build_opener(urllib.request.ProxyHandler({'https':proxy}),NoRedirect())
        request=urllib.request.Request('https://'+host+path, headers=headers)
        with client.open(request, timeout=10) as response:
            return read_body(response)
    host,ip,path = public_target(url)
    conn = http.client.HTTPSConnection(host,timeout=7,context=ssl.create_default_context())
    conn._create_connection = lambda addr,timeout,source_address=None: socket.create_connection((ip,443),timeout)
    try:
        conn.request("GET",path,headers=headers)
        with conn.getresponse() as response:
            return read_body(response)
    finally:
        conn.close()


def check_quote(url, quote):
    if not isinstance(quote,str) or not 4<=len(quote.strip())<=480:
        raise ValueError('대조할 원문을 4~480자로 입력하세요.')
    try:
        mime,text=fetch(url)
    except (OSError,http.client.HTTPException,LookupError,UnicodeError) as exc:
        raise ValueError('원문 연결에 실패했습니다. 링크를 직접 확인한 뒤 검토를 계속하세요.') from exc
    if mime!='text/plain':
        parser=Document()
        parser.feed(text)
        parser.close()
        text=''.join(parser.blocks)
    text=' '.join(text.split())
    needle=' '.join(quote.split())
    index=text.find(needle)
    return {'match':index>=0,'context':text[max(0,index-115):max(0,index)+len(needle)+145] or '본문을 읽지 못했습니다.'}
