// Section timers for profiling builds (-DSW_PROFILE); free otherwise.
#pragma once
#ifdef SW_PROFILE
#include <chrono>
#include <cstdio>
namespace sw::prof {
enum Section { Legal, Denial, Project, Eval, Signature, Economy, Score, Sample, Architect, Net, Decision, NumSections };
inline const char* const NAMES[NumSections] = {"legalActions", "denial", "project", "evaluate", "signature", "economy", "scoreSeat", "sampleWorld", "architectMove", "netValue", "decision"};
inline thread_local double total[NumSections] = {};
inline thread_local long calls[NumSections] = {};
struct Scope {
  Section s;
  std::chrono::steady_clock::time_point t0 = std::chrono::steady_clock::now();
  explicit Scope(Section s_) : s(s_) {}
  ~Scope() {
    total[s] += std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    calls[s]++;
  }
};
inline void report() {
  for (int i = 0; i < NumSections; i++)
    std::fprintf(stderr, "  %-14s %8.3f s  %10ld calls  %7.2f us/call\n", NAMES[i], total[i], calls[i],
                 calls[i] ? 1e6 * total[i] / calls[i] : 0.0);
}
}  // namespace sw::prof
#define SW_PROF(sec) ::sw::prof::Scope swProfScope_##sec(::sw::prof::sec)
#else
#define SW_PROF(sec)
#endif
