export const defaultPacScript = `function FindProxyForURL(url, host) {
  if (dnsDomainIs(host, ".internal.example.com")) {
    return "PROXY corp-proxy.internal:8080; DIRECT";
  }

  if (shExpMatch(url, "*://*.partners.example.net/*")) {
    return "PROXY partner-gateway.internal:8443";
  }

  if (isInNet(myIpAddress(), "10.10.0.0", "255.255.0.0")) {
    return "DIRECT";
  }

  if (dnsResolve("db.internal.example.com") === "10.0.0.10") {
    return "PROXY db-jump.internal:3128; DIRECT";
  }

  return "DIRECT";
}`;

export const exampleBulkInput = `https://api.internal.example.com/v1/health,api.internal.example.com,10.10.20.25
https://www.partners.example.net/dashboard,www.partners.example.net,192.168.1.44
https://www.google.com,www.google.com,10.10.9.8`;
