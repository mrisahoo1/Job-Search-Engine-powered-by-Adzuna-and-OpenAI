"""Local router for the same four handlers deployed on Vercel."""
from http.server import ThreadingHTTPServer
from api import search, outreach, tailor, parse_resume

ROUTES = {"/api/" + module.__name__.split(".")[-1]: module.handler
          for module in (search, outreach, tailor, parse_resume)}


class Router(search.handler, outreach.handler, tailor.handler, parse_resume.handler):
    def do_POST(self):
        endpoint = ROUTES.get(self.path)
        if endpoint is None:
            self.send_error(404)
            return
        endpoint.do_POST(self)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 8765), Router) as server:
        server.serve_forever()
