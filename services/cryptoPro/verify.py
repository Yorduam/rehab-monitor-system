import json
import re
import sys

CADESCOM_BASE64_TO_BINARY = 1
CADESCOM_CADES_BES = 1
CAPICOM_VERIFY_SIGNATURE_ONLY = 0
INVALID_CMS = 'MAA='

CHECK_TRUSTED_ROOT = 0x001
CHECK_TIME_VALIDITY = 0x002
CHECK_SIGNATURE_VALIDITY = 0x004
CHECK_COMPLETE_CHAIN = 0x020
CHECK_NAME_CONSTRAINTS = 0x040
CHECK_BASIC_CONSTRAINTS = 0x080
CHECK_NESTED_VALIDITY_PERIOD = 0x100
CHECK_ONLINE_ALL = 0x1EF
CHECK_OFFLINE_ALL = 0x1F7
CHECK_WITHOUT_REVOCATION = (
    CHECK_TRUSTED_ROOT | CHECK_TIME_VALIDITY | CHECK_SIGNATURE_VALIDITY | CHECK_COMPLETE_CHAIN
    | CHECK_NAME_CONSTRAINTS | CHECK_BASIC_CONSTRAINTS | CHECK_NESTED_VALIDITY_PERIOD
)

HRESULT_RE = re.compile(r'0x[0-9A-Fa-f]{8}')


def send(result):
    sys.stdout.write(json.dumps(result, ensure_ascii=True, separators=(',', ':')))
    sys.stdout.flush()
    sys.exit(0)


def stage(name):
    sys.stderr.write('stage=%s\n' % name)
    sys.stderr.flush()


class Unsupported(Exception):
    pass


def verify_signature(sd, signature, method):
    verify = getattr(sd, 'Verify', None) if method != 'cades' else None
    if verify is not None:
        stage('verify-signature-only')
        try:
            verify(signature, True, CAPICOM_VERIFY_SIGNATURE_ONLY)
            return 'signature-only'
        except TypeError:
            pass
    if method == 'signature-only':
        raise Unsupported('SignedData.Verify is not available')
    stage('verify-cades')
    sd.VerifyCades(signature, CADESCOM_CADES_BES, True)
    return 'cades'


def hresult_of(err):
    for arg in getattr(err, 'args', ()):
        if isinstance(arg, int) and arg < 0:
            return '0x%08X' % (arg & 0xFFFFFFFF)
        if isinstance(arg, int) and arg > 0x7FFFFFFF:
            return '0x%08X' % arg
    match = HRESULT_RE.search(str(err))
    return '0x%08X' % int(match.group(0), 16) if match else None


def status_ok(cert, flags):
    status = cert.IsValid()
    try:
        status.CheckFlag = flags
    except Exception:
        return bool(status.Result), False
    return bool(status.Result), True


def chain_of(pycades, cert_b64, revocation):
    cert = pycades.Certificate()
    cert.Import(cert_b64)
    full = CHECK_OFFLINE_ALL if revocation == 'offline' else CHECK_ONLINE_ALL
    valid, flags_supported = status_ok(cert, full)
    thumbprint = str(cert.Thumbprint).upper()
    if valid:
        return True, ['NoError'], thumbprint
    if not flags_supported:
        return False, ['PartialChain'], thumbprint
    if not status_ok(cert, CHECK_TIME_VALIDITY)[0]:
        return False, ['NotTimeValid'], thumbprint
    if not status_ok(cert, CHECK_WITHOUT_REVOCATION)[0]:
        return False, ['UntrustedRoot'], thumbprint
    return False, ['RevocationStatusUnknown'], thumbprint


def main():
    try:
        req = json.loads(sys.stdin.read())
        mode = req.get('mode')
    except Exception:
        send({'ok': False, 'stage': 'input'})

    try:
        import pycades
    except Exception as err:
        send({'ok': False, 'stage': 'com', 'hresult': None, 'message': type(err).__name__})

    revocation = 'offline' if req.get('revocation') == 'offline' else 'online'

    if mode == 'about':
        try:
            about = pycades.About()
            info = {'ok': True, 'plugin': str(about.Version), 'csp': None}
        except Exception as err:
            send({'ok': False, 'stage': 'com', 'hresult': hresult_of(err)})
        try:
            csp = about.CSPVersion('', 80)
            info['csp'] = '%s.%s.%s' % (csp.MajorVersion, csp.MinorVersion, csp.BuildVersion)
        except Exception:
            info['csp'] = None
        send(info)

    if mode == 'cert':
        stage('chain')
        try:
            valid, status, thumbprint = chain_of(pycades, str(req.get('certificate') or ''), revocation)
        except Exception as err:
            send({'ok': False, 'stage': 'chain', 'hresult': hresult_of(err)})
        send({'ok': True, 'chainValid': valid, 'chainStatus': status, 'certThumbprint': thumbprint})

    if mode == 'selftest':
        method = req.get('method') if req.get('method') in ('signature-only', 'cades') else 'auto'
        try:
            sd = pycades.SignedData()
            sd.ContentEncoding = CADESCOM_BASE64_TO_BINARY
            sd.Content = 'AAAA'
            used = verify_signature(sd, INVALID_CMS, method)
        except Unsupported:
            send({'ok': False, 'stage': 'unsupported'})
        except Exception as err:
            send({'ok': True, 'errorHandled': True, 'hresult': hresult_of(err), 'message': str(err)[:300]})
        send({'ok': False, 'stage': 'selftest', 'method': used, 'message': 'invalid signature was accepted'})

    if mode != 'verify':
        send({'ok': False, 'stage': 'input'})

    try:
        sd = pycades.SignedData()
    except Exception as err:
        send({'ok': False, 'stage': 'com', 'hresult': hresult_of(err)})

    signature = re.sub(r'\s+', '', str(req.get('signature') or ''))
    try:
        sd.ContentEncoding = CADESCOM_BASE64_TO_BINARY
        sd.Content = str(req.get('content') or '')
        method = verify_signature(sd, signature, 'auto')
    except Exception as err:
        send({'ok': False, 'stage': 'signature', 'hresult': hresult_of(err), 'message': str(err)[:300]})

    stage('signers')
    signers = sd.Signers
    if int(signers.Count) != 1:
        send({'ok': False, 'stage': 'signers', 'count': int(signers.Count)})
    signer_thumbprint = str(signers.Item(1).Certificate.Thumbprint).upper()

    stage('chain')
    try:
        valid, status, thumbprint = chain_of(pycades, str(req.get('certificate') or ''), revocation)
    except Exception as err:
        send({'ok': False, 'stage': 'chain', 'hresult': hresult_of(err)})

    send({
        'ok': True,
        'method': method,
        'signerThumbprint': signer_thumbprint,
        'chainValid': valid,
        'chainStatus': status,
        'certThumbprint': thumbprint
    })


if __name__ == '__main__':
    main()
