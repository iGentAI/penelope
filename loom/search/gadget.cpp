// Generic gadget search. A gadget is specified by transitions between configurations through named ports whose
// positions on the border are free: the program looks for the fewest pieces of matter in a w x h box that do it.
//   ./gadget <name> <max pieces> <max w> <max h> [seconds]
#include <bits/stdc++.h>
using namespace std;
// matter: 0 void, 1 '/', 2 '\', 3 bar V of kind '\', 4 bar H of kind '\', 5 bar V of kind '/', 6 bar H of kind '/'
// kind '\': along the bar light passes; across it, it turns as at a '\' mirror and the bar turns. kind '/' is its mirror image.
typedef array<int8_t,8> M; static vector<M> OBJ; // the switches of the law under study, in every orientation
static int side(int s,int t){ if(t>=4) s = s==1?3:s==3?1:s; return (s+t)%4; }
static M image(const M&m,int t,bool sw){ M r; auto f=[&](int q){ return (((q>>2)^(sw?1:0))<<2)|side(q&3,t); }; for(int p=0;p<8;p++) r[f(p)]=f(m[p]); return r; }
static void add_law(const char*txt){ // e.g. "0N0E 0S1E 0W1S 1N1W"
  M c; string S="NESW"; stringstream ss(txt); string w; while(ss>>w){ int a=(w[0]-'0')*4+S.find(w[1]), b=(w[2]-'0')*4+S.find(w[3]); c[a]=b; c[b]=a; }
  set<M> seen; for(auto&o:OBJ) seen.insert(min(o,image(o,0,true))); for(int t=0;t<8;t++){ M a=image(c,t,false), k=min(a,image(a,0,true)); if(seen.insert(k).second) OBJ.push_back(a); } }
static string glyph(int m){ if(m<=0) return " . "; if(m==1) return " / "; if(m==2) return " \\ "; string r=" "; r+=char('a'+((m-3)>>1)); r+=char('0'+((m-3)&1)); return r; }
static string show(const M&m){ static const char*S="NESW"; string r; for(int p=0;p<8;p++) if(m[p]>p){ r+=" "; r+=char('0'+(p>>2)); r+=S[p&3]; r+="-"; r+=char('0'+(m[p]>>2)); r+=S[m[p]&3]; } return r; }
static const int DX[4]={0,1,0,-1}, DY[4]={-1,0,1,0}; // N E S W
static int KINDS=7;
struct T{ int c0,c1,in,out; };
struct Spec{ string name; int ports,configs; vector<T> t; vector<pair<int,int>> samerow, samecol; vector<int> east; }; // east: ports that must lie on the right border
struct Pos{ int x,y,d; bool operator==(const Pos&o)const{return x==o.x&&y==o.y&&d==o.d;} };
struct S{
  Spec sp; int W,H,maxc,bestc; long long nodes=0; double deadline; bool stop=false; int cost=0;
  int8_t cell[4][64]; bool known[4]; int8_t cur[64]; Pos port[12]; bool has[12]; vector<int8_t> sol[4]; Pos sport[12]; bool found=false;
  static double now(){ return chrono::duration<double>(chrono::steady_clock::now().time_since_epoch()).count(); }
  // a port is a border edge, written as the photon entering it: first cell and direction
  bool aligned(){ for(int p:sp.east) if(has[p]&&port[p].d!=3) return false; for(auto&p:sp.samerow) if(has[p.first]&&has[p.second]&&!(port[p.first].y==port[p.second].y && port[p.first].d==1 && port[p.second].d==3)) return false; for(auto&p:sp.samecol) if(has[p.first]&&has[p.second]&&!(port[p.first].x==port[p.second].x && port[p.first].d==2 && port[p.second].d==0)) return false; return true; }
  // Re-simulate a finished gadget from its stored configurations alone, forwards and backwards in time.
  bool one(int a,int b,Pos in,Pos out){
    vector<int> g(W*H); for(int i=0;i<W*H;i++) g[i]=max(0,(int)cell[a][i]); int x=in.x,y=in.y,d=in.d;
    for(int n=0;n<200;n++){ if(x<0||y<0||x>=W||y>=H) break; int&c=g[y*W+x]; if(c==1) d^=1; else if(c==2) d=3-d; else if(c>=3){ int st=(c-3)&1,q=OBJ[(c-3)>>1][4*st+((d+2)&3)]; c=c-st+(q>>2); d=q&3; } x+=DX[d]; y+=DY[d]; }
    if(!(Pos{x-DX[d],y-DY[d],(d+2)&3}==out)) return false; for(int i=0;i<W*H;i++) if(g[i]!=max(0,(int)cell[b][i])) return false; return true;
  }
  long long rejected=0;
  bool verify(){ for(auto&t:sp.t) if(!one(t.c0,t.c1,port[t.in],port[t.out])||!one(t.c1,t.c0,port[t.out],port[t.in])) return false; return true; }
  void phase(int k){
    if(stop) return; if(k==(int)sp.t.size()){ if(!verify()){ rejected++; return; } if(cost<bestc){ bestc=cost; found=true; for(int c=0;c<sp.configs;c++) sol[c].assign(cell[c],cell[c]+W*H); for(int i=0;i<sp.ports;i++) sport[i]=port[i]; } return; }
    T&t=sp.t[k]; int8_t sv[64]; memcpy(sv,cur,64); memcpy(cur,cell[t.c0],64);
    if(has[t.in]) walk(k,port[t.in].x,port[t.in].y,port[t.in].d,0);
    else for(int s=0;s<2*(W+H)&&!stop;s++){ Pos p=s<W?Pos{s,0,2}:s<2*W?Pos{s-W,H-1,0}:s<2*W+H?Pos{0,s-2*W,1}:Pos{W-1,s-2*W-H,3}; bool dup=false; for(int i=0;i<sp.ports;i++) if(has[i]&&port[i]==p) dup=true; if(dup) continue; has[t.in]=true; port[t.in]=p; memcpy(cur,cell[t.c0],64); if(aligned()) walk(k,p.x,p.y,p.d,0); has[t.in]=false; } // every attempt starts from the untouched configuration
    memcpy(cur,sv,64);
  }
  void leave(int k,int x,int y,int d){ // photon left the box moving d from cell (x-DX,y-DY)
    T&t=sp.t[k]; Pos p{x-DX[d],y-DY[d],(d+2)&3}; bool fresh=false;
    if(has[t.out]){ if(!(port[t.out]==p)) return; } else { for(int i=0;i<sp.ports;i++) if(has[i]&&port[i]==p) return; has[t.out]=true; port[t.out]=p; fresh=true; }
    if(aligned()){
      if(!known[t.c1]){ bool same=true; for(int i=0;i<W*H;i++) if(cur[i]!=cell[t.c0][i]) same=false; if(same){ if(fresh) has[t.out]=false; return; } } // configurations must differ
      if(known[t.c1]){ bool ok=true; for(int i=0;i<W*H;i++) if(cur[i]!=cell[t.c1][i]){ ok=false; break; } if(ok) phase(k+1); }
      else { known[t.c1]=true; int8_t sv[64]; memcpy(sv,cell[t.c1],64); memcpy(cell[t.c1],cur,64); phase(k+1); memcpy(cell[t.c1],sv,64); known[t.c1]=false; }
    }
    if(fresh) has[t.out]=false;
  }
  void walk(int k,int x,int y,int d,int steps){
    for(;;){
      if((++nodes&0xfffff)==0 && now()>deadline) stop=true; if(stop||steps++>80) return;
      if(x<0||y<0||x>=W||y>=H){ leave(k,x,y,d); return; }
      int i=y*W+x,c=cur[i];
      if(c<0){
        for(int m=0;m<KINDS&&!stop;m++){ int dc=m?1:0; if(cost+dc>maxc||cost+dc>=bestc) continue; cost+=dc; int8_t a[4]; for(int q=0;q<sp.configs;q++){ a[q]=cell[q][i]; cell[q][i]=m; } int8_t keep[64]; memcpy(keep,cur,64); cur[i]=m; walk(k,x,y,d,steps); memcpy(cur,keep,64); for(int q=0;q<sp.configs;q++) cell[q][i]=a[q]; cost-=dc; }
        return;
      }
      if(c==1) d^=1; else if(c==2) d=3-d; else if(c>=3){ int s=(c-3)&1, q=OBJ[(c-3)>>1][4*s+((d+2)&3)]; cur[i]=c-s+(q>>2); d=q&3; }
      x+=DX[d]; y+=DY[d];
    }
  }
  void solve(int w,int h,int mc){ W=w;H=h;maxc=mc;bestc=mc+1;found=false;cost=0;memset(cell,-1,sizeof cell);memset(cur,-1,64);memset(known,0,sizeof known);known[0]=true;memset(has,0,sizeof has); phase(0); }
  void print(){ static const char*nm="NESW"; for(int y=0;y<H;y++){ for(int c=0;c<sp.configs;c++){ for(int x=0;x<W;x++){ int m=sol[c][y*W+x]; printf("%s",glyph(m).c_str()); } printf("     "); } printf("\n"); } for(int i=0;i<sp.ports;i++) printf("  port %d: cell (%d,%d) from the %c",i,sport[i].x,sport[i].y,nm[(sport[i].d+2)&3]); printf("\n"); }
};
int main(int argc,char**argv){
  map<string,Spec> sp;
  // a line that can be marked in passing; marked, it diverts column traffic and is idle again
  sp["mark"]={"mark",5,2,{{0,0,0,1},{0,1,2,3},{1,0,0,4}}};
  sp["markcol"]={"markcol",5,2,{{0,0,0,1},{0,1,2,3},{1,0,0,4}},{},{{0,1}}};
  // a door: one line passes or is sent elsewhere; another line toggles it on the way through
  sp["door"]={"door",5,2,{{0,0,0,1},{0,1,3,4},{1,1,0,2},{1,0,3,4}}};
  // the same with the toggling photon on two rails that know the state
  sp["door2"]={"door2",7,2,{{0,0,0,1},{0,1,3,4},{1,1,0,2},{1,0,5,6}}};
  sp["door1"]={"door1",6,2,{{0,0,0,1},{0,1,3,4},{1,1,0,2},{1,0,4,5}}};
  // toggle in passing
  sp["flip"]={"flip",2,2,{{0,1,0,1},{1,0,0,1}}};
  // read into rails, destructive
  sp["read"]={"read",3,2,{{0,0,0,1},{1,0,0,2}}};
  // non destructive read
  sp["test"]={"test",3,2,{{0,0,0,1},{1,1,0,2},{0,1,3,4}}}; sp["test"].ports=5;
  sp["rail"]={"rail",7,2,{{0,0,0,1},{0,1,3,4},{1,1,0,2},{1,0,5,6}},{{0,1}},{{3,4},{5,6}}};
  // a call crosspoint: idle column traffic passes; a line calls down and marks; the answer from above leaves on the line
  sp["call"]={"call",4,2,{{0,1,0,1},{1,0,2,3},{0,0,2,1}}};
  sp["callx"]={"callx",4,2,{{0,1,0,1},{1,0,2,3},{0,0,2,1}},{{0,3}},{{2,1}}};
  sp["test"]={"test",5,2,{{0,1,3,4},{0,0,0,1},{1,1,0,2}}};
  sp["flip"]={"flip",2,2,{{0,1,0,1},{1,0,0,1}}};
  // woven forms: lines continue on their row, columns on their column, both outcomes of a test go on to the right
  sp["wtest"]={"wtest",5,2,{{0,1,3,4},{0,0,0,1},{1,1,0,2}},{{0,1}},{{3,4}},{2}};
  sp["wcall"]={"wcall",4,2,{{0,1,0,1},{1,0,2,3},{0,0,2,1}},{{0,3}},{{2,1}},{}};
  sp["wflip"]={"wflip",2,2,{{0,1,0,1},{1,0,0,1}},{},{{0,1}},{}};
  // the same tests, but one pass along the column flips the bit whatever it was
  sp["ttest"]={"ttest",5,2,{{0,1,3,4},{1,0,3,4},{0,0,0,1},{1,1,0,2}}};
  sp["wttest"]={"wttest",5,2,{{0,1,3,4},{1,0,3,4},{0,0,0,1},{1,1,0,2}},{{0,1}},{{3,4}},{2}};
  if(argc<5){ for(auto&p:sp) printf("%s ",p.first.c_str()); puts(""); return 0; }
  S s; s.sp=sp[argv[1]]; int mc=atoi(argv[2]),mw=atoi(argv[3]),mh=atoi(argv[4]); double sec=argc>5?atof(argv[5]):60; for(int i=6;i<argc;i++) add_law(argv[i]); KINDS=3+2*OBJ.size(); double t0=S::now(); s.deadline=t0+sec; int best=mc+1;
  for(int area=1;area<=mw*mh&&!s.stop;area++) for(int w=1;w<=mw&&!s.stop;w++) if(area%w==0&&area/w<=mh){ s.solve(w,area/w,best-1); if(s.found){ best=s.bestc; printf("%s: %d pieces in %d x %d (%.1fs)\n",argv[1],best,s.W,s.H,S::now()-t0); s.print(); set<int> used; for(int c=0;c<s.sp.configs;c++) for(auto m:s.sol[c]) if(m>=3) used.insert((m-3)>>1); for(int o:used) printf("     %c:%s\n",'a'+o,show(OBJ[o]).c_str()); fflush(stdout); } }
  printf("%s: %s after %.1fs, %lld nodes%s, %lld rejected by re-simulation\n",argv[1],best<=mc?"done":"none",S::now()-t0,s.nodes,s.stop?" (TIME LIMIT, not exhaustive)":", exhaustive",s.rejected);
}
