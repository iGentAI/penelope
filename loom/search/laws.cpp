// The search for the law once more, written independently of gadget.cpp and in the way in which weft/worlds/Laws.weft does it: a board is
// one word, five bits to a cell (31: nothing known yet); what lies in a cell is decided when light enters it; all states of the search
// lie on an explicit stack. A box of 3 x 3 contains all smaller ones, and of the twelve doors for the first way in only two are
// different (corner, middle). There is no limit on the length of a path: the laws can be run backwards, so light that has come in
// from outside cannot run in a circle.
//   g++ -O3 -march=native -std=c++20 -o laws laws.cpp && ./laws <pieces> [law]
#include <bits/stdc++.h>
using namespace std; typedef unsigned long long U; typedef array<int,8> M; // M[4 * position + side] = where light comes out
static vector<M> every; static void gen(M m){ int i=0; while(i<8&&m[i]>=0)i++; if(i==8){every.push_back(m);return;} for(int j=i+1;j<8;j++) if(m[j]<0){ M n=m; n[i]=j;n[j]=i; gen(n);} }
static int side(int s,int t){ if(t>=4) s=s==1?3:s==3?1:s; return (s+t)%4; }
static M image(const M&m,int t,bool sw){ M r; auto f=[&](int q){ return (((q>>2)^(sw?1:0))<<2)|side(q&3,t); }; for(int p=0;p<8;p++) r[f(p)]=f(m[p]); return r; }
static M canon(const M&m){ M b=m; for(int t=0;t<8;t++) for(int w=0;w<2;w++) b=min(b,image(m,t,w)); return b; }
struct St{ U a,b,c; int i,d,ph,cost,kn,steps; int port[5]; };  // the board in both of its states, and as it is now; where the light is; what is decided
struct Spec{ const char*n; vector<array<int,4>> t; };          // state before, state after, door in, door out
int main(int argc,char**argv){
  M e; e.fill(-1); gen(e); map<M,int> cls; for(auto&m:every) cls[canon(m)]++; vector<M> reps; for(auto&k:cls) reps.push_back(k.first);
  vector<Spec> specs={{"flip",{{0,1,0,1},{1,0,0,1}}},{"test",{{0,1,3,4},{0,0,0,1},{1,1,0,2}}},{"call",{{0,1,0,1},{1,0,2,3},{0,0,2,1}}}}; int maxc=argc>1?atoi(argv[1]):4, only=argc>2?atoi(argv[2]):-1;
  int ec[12],ed[12],n=0; for(int x=0;x<3;x++){ec[n]=x;ed[n++]=2;} for(int y=0;y<3;y++){ec[n]=3*y+2;ed[n++]=3;} for(int x=0;x<3;x++){ec[n]=6+x;ed[n++]=0;} for(int y=0;y<3;y++){ec[n]=3*y;ed[n++]=1;} // doors: cell and direction
  int nx[36]; for(int i=0;i<9;i++) for(int d=0;d<4;d++){ int x=i%3,y=i/3; x+=(d==1)-(d==3); y+=(d==2)-(d==0); if(x>=0&&y>=0&&x<3&&y<3) nx[4*i+d]=3*y+x; else for(int q=0;q<12;q++) if(ec[q]==i&&ed[q]==((d+2)&3)) nx[4*i+d]=-1-q; }
  U total=0; int longest=0; for(size_t L=0;L<reps.size();L++){ if(only>=0&&(int)L!=only) continue; vector<M> obj; { set<M> seen; for(int t=0;t<8;t++){ M a=image(reps[L],t,false),b=image(reps[L],t,true); if(seen.insert(min(a,b)).second) obj.push_back(a);} }
    int K=3+2*obj.size(), go[19*4]; for(int k=0;k<K;k++) for(int d=0;d<4;d++) go[4*k+d]= k==0? d : k==1? 4+(d^1) : k==2? 8+(3-d) : [&]{ const M&m=obj[(k-3)>>1]; int q=m[4*((k-3)&1)+((d+2)&3)]; return 4*(3+2*((k-3)>>1)+(q>>2))+(q&3); }();
    for(auto&S:specs){ U steps=0; int found=-1; auto t0=chrono::steady_clock::now();
      for(int lim=1;lim<=maxc&&found<0;lim++){ vector<St> st; const U none=(1ULL<<45)-1; for(int q=1;q>=0;q--){ St s; s.a=s.b=s.c=none; s.ph=s.cost=s.steps=0; s.kn=1; for(int&p:s.port) p=-1; s.port[S.t[0][2]]=q; s.i=ec[q]; s.d=ed[q]; st.push_back(s); }
        while(!st.empty()&&found<0){ St s=st.back(); st.pop_back();
          for(;;){ steps++; int sh=5*s.i, k=(s.c>>sh)&31;
            if(k==31){ for(int m=K-1;m>=1;m--) if(s.cost<lim){ St q=s; U x=(U)(31^m)<<sh; q.a^=x;q.b^=x;q.c^=x;q.cost++; st.push_back(q);} U x=(U)31<<sh; s.a^=x;s.b^=x;s.c^=x; k=0; } // anything may be here; go on with the void
            int z=go[4*k+s.d]; if(z>>2!=k) s.c^=(U)(k^(z>>2))<<sh; s.d=z&3; int to=nx[4*s.i+s.d]; if(to>=0){ s.i=to; longest=max(longest,++s.steps); continue; }
            int q=-1-to; auto&t=S.t[s.ph]; if(s.port[t[3]]>=0){ if(s.port[t[3]]!=q) break; } else { bool dup=false; for(int p:s.port) if(p==q) dup=true; if(dup) break; s.port[t[3]]=q; } // out through the right door?
            if(s.kn>>t[1]&1){ if(s.c!=(t[1]?s.b:s.a)) break; } else { if(s.c==s.a) break; s.b=s.c; s.kn|=2; }                                                                        // and is everything as it should be?
            if(++s.ph==(int)S.t.size()){ found=s.cost; break; }
            auto&u=S.t[s.ph]; s.c=u[0]?s.b:s.a; s.steps=0; if(s.port[u[2]]>=0){ s.i=ec[s.port[u[2]]]; s.d=ed[s.port[u[2]]]; continue; }
            for(int p=11;p>=0;p--){ bool dup=false; for(int r:s.port) if(r==p) dup=true; if(dup) continue; St v=s; v.port[u[2]]=p; v.i=ec[p]; v.d=ed[p]; st.push_back(v); } break; } } }
      total+=steps; printf("%2zu %s kinds %2d: %2d   steps %12llu  %.2fs\n",L,S.n,K,found,steps,chrono::duration<double>(chrono::steady_clock::now()-t0).count()); fflush(stdout); } }
  printf("total steps %llu, longest way inside %d\n",total,longest);
}
