// The browser starts this small program and talks to it through standard input and output.
// It only passes messages on to the Bookmark Saver app through a private pipe. No network, writes no files.
using System; using System.IO; using System.IO.Pipes; using System.Reflection; using System.Security.Principal; using System.Text; using System.Text.RegularExpressions; using System.Threading;
[assembly: AssemblyTitle("Bookmark Saver connector bridge")] [assembly: AssemblyCompany("FTFX Tech Solutions")] [assembly: AssemblyVersion("0.1.0.0")]
static class Bridge {
  const int MaxIn = 16 * 1024 * 1024, MaxOut = 1024 * 1024; // the browser accepts at most 1 MB per message
  static bool Fill(Stream s, byte[] b, int n) { int at = 0; while (at < n) { int r = s.Read(b, at, n - at); if (r <= 0) return false; at += r; } return true; }
  static byte[] Read(Stream s, int max) {
    byte[] h = new byte[4]; if (!Fill(s, h, 4)) return null; uint n = BitConverter.ToUInt32(h, 0); if (n == 0 || n > max) return null;
    byte[] b = new byte[n]; return Fill(s, b, (int)n) ? b : null;
  }
  static void Write(Stream s, byte[] b) { byte[] all = new byte[b.Length + 4]; BitConverter.GetBytes((uint)b.Length).CopyTo(all, 0); b.CopyTo(all, 4); s.Write(all, 0, all.Length); s.Flush(); }
  static void Copy(Stream from, Stream to, int max) { try { byte[] b; while ((b = Read(from, max)) != null) Write(to, b); } catch (IOException) { } catch (ObjectDisposedException) { } Environment.Exit(0); }
  static string Value(string json, string key) { Match m = Regex.Match(json, "\"" + key + "\"\\s*:\\s*\"([A-Za-z0-9_-]{16,100})\""); return m.Success ? m.Groups[1].Value : null; }
  static int Main(string[] args) {
    Stream input = Console.OpenStandardInput(), output = Console.OpenStandardOutput();
    try {
      string origin = args.Length > 0 && Regex.IsMatch(args[0], "^chrome-extension://[a-p]{32}/$") ? args[0] : null; if (origin == null) return 2;
      string test = Environment.GetEnvironmentVariable("BOOKMARK_SAVER_TEST_ROOT");
      string dir = string.IsNullOrEmpty(test) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Bookmark Saver") : test;
      string json = File.ReadAllText(Path.Combine(dir, "bridge.json")), pipe = Value(json, "pipe"), secret = Value(json, "secret"); if (pipe == null || secret == null) return 3;
      NamedPipeClientStream app = new NamedPipeClientStream(".", pipe, PipeDirection.InOut, PipeOptions.Asynchronous, TokenImpersonationLevel.Anonymous); app.Connect(2000);
      Write(app, Encoding.UTF8.GetBytes("{\"t\":\"open\",\"secret\":\"" + secret + "\",\"origin\":\"" + origin + "\"}"));
      Thread back = new Thread(delegate() { Copy(app, output, MaxOut); }); back.IsBackground = true; back.Start();
      Copy(input, app, MaxIn); return 0;
    } catch (IOException) { return 4; } catch (TimeoutException) { return 4; } catch (UnauthorizedAccessException) { return 4; }
  }
}
