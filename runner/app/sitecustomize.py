# Copied next to every experiment script and loaded by Python at start-up.
# Blocks outgoing network calls so experiments stay offline and reproducible.
import socket

_MESSAGE = "Network access is disabled in the runner"
_NET_FAMILIES = {socket.AF_INET, socket.AF_INET6}


def _blocked(*args, **kwargs):
    raise OSError(_MESSAGE)


def _guard(original):
    def wrapper(self, *args, **kwargs):
        if self.family in _NET_FAMILIES:
            raise OSError(_MESSAGE)
        return original(self, *args, **kwargs)

    return wrapper


socket.socket.connect = _guard(socket.socket.connect)
socket.socket.connect_ex = _guard(socket.socket.connect_ex)
socket.socket.sendto = _guard(socket.socket.sendto)
socket.getaddrinfo = _blocked
socket.gethostbyname = _blocked
socket.gethostbyname_ex = _blocked
socket.create_connection = _blocked
