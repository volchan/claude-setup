// gh with the reduced tokens of one project. Built twice: gh.exe, and gh-board.exe for boards.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;

static class GhAgents
{
    const string RealGh = @"<gh>";

    static int Main()
    {
        string exe = Assembly.GetExecutingAssembly().Location;
        string dir = Path.GetDirectoryName(Path.GetDirectoryName(exe));
        string name = Path.GetFileNameWithoutExtension(exe).ToLowerInvariant() == "gh-board" ? "board" : "repo";
        try
        {
            string hex = File.ReadAllText(Path.Combine(dir, name + ".token")).Trim();
            byte[] blob = new byte[hex.Length / 2];
            for (int i = 0; i < blob.Length; i++) blob[i] = Convert.ToByte(hex.Substring(2 * i, 2), 16);
            string token = Encoding.Unicode.GetString(ProtectedData.Unprotect(blob, null, DataProtectionScope.CurrentUser));
            if (token.Length == 0) throw new Exception("it is empty");
            Environment.SetEnvironmentVariable("GH_TOKEN", token);
        }
        catch (Exception e)
        {
            Console.Error.WriteLine("gh: no usable token '" + name + "' in " + dir + ": " + e.Message);
            return 1;
        }
        // The arguments go on exactly as they came: no shell and no second parsing.
        string line = Environment.CommandLine;
        int end = line.StartsWith("\"") ? line.IndexOf('"', 1) + 1 : line.IndexOfAny(new[] { ' ', '\t' });
        string rest = end <= 0 || end >= line.Length ? "" : line.Substring(end);
        Console.CancelKeyPress += delegate(object s, ConsoleCancelEventArgs a) { a.Cancel = true; };
        using (Process p = Process.Start(new ProcessStartInfo(RealGh, rest) { UseShellExecute = false }))
        {
            p.WaitForExit();
            return p.ExitCode;
        }
    }
}
