// Standalone Windows x64 GUI launcher. Compile with build.sh or MSVC.
#ifdef _MSC_VER
#include <windows.h>
typedef WCHAR W;
#define start WinMainCRTStartup
#else
typedef unsigned short W;
typedef unsigned int DWORD;
typedef struct { DWORD cb; char pad[100]; } STARTUPINFOW;
typedef struct { void *hProcess,*hThread; DWORD pid,tid; } PROCESS_INFORMATION;
extern DWORD GetModuleFileNameW(void*,W*,DWORD),GetFileAttributesW(const W*),GetEnvironmentVariableW(const W*,W*,DWORD);
extern int CreateProcessW(const W*,W*,void*,void*,int,DWORD,void*,const W*,STARTUPINFOW*,PROCESS_INFORMATION*);
extern int MessageBoxW(void*,const W*,const W*,DWORD);
extern void ExitProcess(DWORD);
#endif
static W base[8192],edge[8192],cmd[30000];
static STARTUPINFOW si;
static PROCESS_INFORMATION pi;
static W *append(W *d,const W *s){while(*s)*d++=*s++;*d=0;return d;}
static int find(const W *key){
 DWORD n=GetEnvironmentVariableW(key,edge,4096);
 if(!n||n>=4096)return 0;
 append(edge+n,L"\\Microsoft\\Edge\\Application\\msedge.exe");
 return GetFileAttributesW(edge)!=0xffffffff;
}
void start(void){
 DWORD n=GetModuleFileNameW(0,base,4096);
 if(n&&n<4096&&(find(L"ProgramFiles(x86)")||find(L"ProgramFiles")||find(L"LOCALAPPDATA"))){
  while(n&&base[n-1]!='\\')--n;
  base[n]=0;
  W *p=append(cmd,L"\"");
  p=append(p,edge);p=append(p,L"\" --no-first-run --no-default-browser-check --user-data-dir=\"");
  p=append(p,base);p=append(p,L"data\" --app=\"file:///");
  for(DWORD i=0;i<n;i++){
   W c=base[i];
   if(c=='#')p=append(p,L"%23");
   else if(c=='%')p=append(p,L"%25");
   else if(c==' ')p=append(p,L"%20");
   else *p++=c=='\\'?'/':c;
  }
  append(p,L"index.html\"");
  append(base+n,L"index.html");
  si.cb=sizeof(si);
  if(GetFileAttributesW(base)!=0xffffffff&&CreateProcessW(edge,cmd,0,0,0,0,0,0,&si,&pi))ExitProcess(0);
 }
 MessageBoxW(0,L"Please extract all files and check Microsoft Edge, or open index.html directly.",L"GPT Archive",16);
 ExitProcess(1);
}
